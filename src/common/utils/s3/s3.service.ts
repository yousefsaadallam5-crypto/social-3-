import { PutObjectCommand, HeadObjectCommand, GetObjectTaggingCommand, GetObjectCommand, DeleteObjectCommand, DeleteObjectsCommand, ListObjectsV2Command, ObjectCannedACL } from "@aws-sdk/client-s3"
import { Upload } from "@aws-sdk/lib-storage"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import { AppError } from "../app-error"
import { config } from "../../../config/config.services"
import { randomUUID } from "node:crypto"
import { createReadStream } from "node:fs"
import { unlink } from "node:fs/promises"
import { s3Client, BUCKET, APP_NAME } from "./s3.config"

const buildKey = (folder: string, originalname: string) =>
    `${APP_NAME}/${folder}/${randomUUID()}__${originalname.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "file"}`

export const uploadFile = async ({
    path = "general",
    file,
    ACL = "private"
}: {
    path?: string
    file: Express.Multer.File
    ACL?: ObjectCannedACL
}): Promise<string> =>{
    const Key = buildKey(path, file.originalname)
    await s3Client.send(
        new PutObjectCommand({
            Bucket: BUCKET,
            Key,
            Body: file.buffer,
            ContentType: file.mimetype,
            ...(ACL === "private" ? {} : { ACL })
        })
    )
    return Key
}

export const uploadFiles = async({
    path = "general",
    files,
    ACL = "private"
}: {
    path?: string
    files: Express.Multer.File[]
    ACL?: ObjectCannedACL
}): Promise<string[]> =>
    Promise.all(files.map((file) => uploadFile({ path, file, ACL })))

export const uploadLargeFile = async ({
    path = "general",
    file,
    ACL = "private"
}: {
    path?: string
    file: Express.Multer.File
    ACL?: ObjectCannedACL
}): Promise<string> =>{
    const Key = buildKey(path, file.originalname)
    const upload = new Upload({
        client: s3Client,
        params: {
            Bucket: BUCKET,
            Key,
            Body: createReadStream(file.path),
            ContentType: file.mimetype,
            ...(ACL === "private" ? {} : { ACL })
        },
        partSize: 5 * 1024 * 1024,
        queueSize: 4
    })

    try { await upload.done(); } finally { await unlink(file.path).catch(() => undefined)}
    return Key
}

export const createPresignedUploadLink = async ({
    path = "general",
    originalname,
    ContentType,
    expiresIn = 120
}: {
    path?: string
    originalname: string
    ContentType: string
    expiresIn?: number
}) =>{
    const Key = buildKey(path, originalname)
    const url = await getSignedUrl(
        s3Client,
        new PutObjectCommand({ Bucket: BUCKET, Key, ContentType }),
        { expiresIn, signableHeaders: new Set(["content-type"]) }
    )
    return { url, Key }
}

export const getFile = async (Key: string) =>
    s3Client.send(new GetObjectCommand({ Bucket: BUCKET, Key }))

export const createPresignedGetLink = async ({
    Key,
    expiresIn = 120,
    downloadName
}: {
    Key: string
    expiresIn?: number
    downloadName?: string
}) =>{
    const command = new GetObjectCommand({
        Bucket: BUCKET,
        Key,
        ResponseContentDisposition: downloadName
            ? `attachment; filename="${downloadName}"`
            : undefined
    })
    return getSignedUrl(s3Client, command, { expiresIn })
}

export const deleteFile = async (Key: string) =>
    s3Client.send(new DeleteObjectCommand({ Bucket: BUCKET, Key }))

export const deleteFiles = async (Keys: string[]) =>
    s3Client.send(
        new DeleteObjectsCommand({
            Bucket: BUCKET,
            Delete: { Objects: Keys.map((Key) => ({ Key })), Quiet: false }
        })
    )

export const deleteFolderByPrefix = async (Prefix: string) =>{
    let ContinuationToken: string | undefined
    do {
        const list = await s3Client.send(
            new ListObjectsV2Command({ Bucket: BUCKET, Prefix, ContinuationToken })
        )
        if (list.Contents?.length) {
            const result = await deleteFiles(list.Contents.map((item) => item.Key!))
            if (result.Errors?.length) throw new AppError(502, "Some files could not be deleted")
        }
        ContinuationToken = list.IsTruncated ? list.NextContinuationToken : undefined
    } while (ContinuationToken)
}

export type UploadPurpose = "post" | "profile" | "general"
export const uploadTypes = ["image/jpeg", "image/png", "image/webp", "video/mp4", "application/pdf"]
export const maxUploadBytes = (contentType: string, purpose: UploadPurpose) =>
    purpose === "profile" ? 2 * 1024 * 1024 : contentType === "video/mp4" ? 200 * 1024 * 1024 : 5 * 1024 * 1024

export const userPrefix = (userId: string) => `${APP_NAME}/users/${userId}/`
export const belongsToUser = (userId: string, key: string) => key.startsWith(userPrefix(userId))
export const presignUserUpload = async (userId: string, originalname: string, contentType: string, purpose: UploadPurpose) =>{
    if (!BUCKET) throw new AppError(503, "S3 bucket is not configured")
    if (!uploadTypes.includes(contentType) || (purpose === "profile" && !contentType.startsWith("image/"))) {
        throw new AppError(400, "Unsupported file type")
    }
    return createPresignedUploadLink({ path: `users/${userId}/presigned/${purpose}`, originalname, ContentType: contentType })
}

export const confirmUploadedFile = async (userId: string, key: string, purpose?: UploadPurpose) =>{
    const prefix = `${APP_NAME}/users/${userId}/presigned/`
    if (!key.startsWith(prefix)) throw new AppError(403, "Upload key does not belong to this user")
    const actualPurpose = key.slice(prefix.length).split("/")[0] as UploadPurpose
    if (!["post", "profile", "general"].includes(actualPurpose) || (purpose && actualPurpose !== purpose)) {
        throw new AppError(400, "Upload purpose does not match")
    }
    try {
        const result = await s3Client.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }))
        const type = result.ContentType ?? ""
        if (!uploadTypes.includes(type) || (actualPurpose === "profile" && !type.startsWith("image/")) ||
            !result.ContentLength || result.ContentLength > maxUploadBytes(type, actualPurpose)) {
            throw new AppError(400, "Uploaded file type or size is invalid")
        }
        if (config.requireLambdaValidation) {
            const tags = await s3Client.send(new GetObjectTaggingCommand({ Bucket: BUCKET, Key: key }))
            const validation = tags.TagSet?.find(tag => tag.Key === "upload-status")?.Value
            if (validation === "rejected") throw new AppError(400, "Upload rejected by Lambda")
            if (validation !== "validated") throw new AppError(409, "Upload is still being validated. Try again shortly.")
        }
        return { Key: key, ContentType: type, size: result.ContentLength }
    } catch (error) {
        if (error instanceof AppError) throw error
        if (["NotFound", "NoSuchKey"].includes((error as Error).name)) throw new AppError(404, "Uploaded file not found")
        throw new AppError(502, "Could not verify S3 upload")
    }
}
