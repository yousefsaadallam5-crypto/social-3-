import type { Response } from "express"
import { pipeline } from "node:stream/promises"
import type { Readable } from "node:stream"
import { AuthenticatedRequest } from "../../common/interface"
import { AppError } from "../../common/utils/app-error"
import { Post } from "../post/post.model"
import { canViewPost } from "../post/post.service"
import { User } from "../user/user.model"
import {
    uploadFile, uploadFiles, uploadLargeFile, presignUserUpload, confirmUploadedFile,
    createPresignedGetLink, getFile, deleteFile, deleteFiles, belongsToUser
} from "../../common/utils/s3"

const owner = (req: AuthenticatedRequest) => req.user!.userId
const fileKey = (value: unknown) =>{
    if (typeof value !== "string" || !value || value.length > 1024) throw new AppError(400, "Valid key is required")
    return value
}
const requireOwner = (userId: string, key: string) =>{
    if (!belongsToUser(userId, key)) throw new AppError(403, "You do not own this file")
}
const requireReadable = async (userId: string, key: string) =>{
    if (belongsToUser(userId, key)) return
    const posts = await Post.find({ attachments: key })
    for (const post of posts) if (await canViewPost(userId, post)) return
    if (await User.exists({ profileImage: key, isVerified: true })) return
    throw new AppError(404, "File not found")
}
const requireUnused = async (key: string) =>{
    if (await Post.exists({ attachments: key }) || await User.exists({ profileImage: key })) {
        throw new AppError(409, "Remove the file from the post or profile before deleting it")
    }
}

const readObject = async (key: string) =>{
    try {
        return await getFile(key)
    } catch (error) {
        if ((error as Error).name === "NoSuchKey") throw new AppError(404, "File not found")
        throw error
    }
}

export class StorageController {
    localUpload = async (req: AuthenticatedRequest, res: Response) =>{
        if (!req.file) throw new AppError(400, "File is required")
        return res.status(201).json({ message: "Uploaded locally", data: { url: `/uploads/local/${encodeURIComponent(req.file.filename)}`}})
    }
    uploadFile = async (req: AuthenticatedRequest, res: Response) =>{
        if (!req.file) throw new AppError(400, "File is required")
        const Key = await uploadFile({ path: `users/${owner(req)}/files`, file: req.file })
        return res.status(201).json({ message: "Done", data: {Key}})
    }
    uploadFiles = async (req: AuthenticatedRequest, res: Response) =>{
        const files = req.files as Express.Multer.File[]
        if (!files?.length) throw new AppError(400, "Files are required")
        const Keys = await uploadFiles({ path: `users/${owner(req)}/files`, files })
        return res.status(201).json({ message: "Done", data: { Keys } })
    }
    uploadLargeFile = async (req: AuthenticatedRequest, res: Response) =>{
        if (!req.file) throw new AppError(400, "File is required")
        const Key = await uploadLargeFile({ path: `users/${owner(req)}/large`, file: req.file })
        return res.status(201).json({ message: "Done", data: { Key } })
    }
    presignedUpload = async (req: AuthenticatedRequest, res: Response) =>{
        const { originalname, ContentType, purpose } = req.body
        return res.json({ message: "Done", data: await presignUserUpload(owner(req), originalname, ContentType, purpose) })
    }
    confirmUpload = async (req: AuthenticatedRequest, res: Response) =>
        res.json({ message: "Upload verified", data: await confirmUploadedFile(owner(req), req.body.Key) })
    getFile = async (req: AuthenticatedRequest, res: Response) =>{
        const Key = fileKey(req.query.key)
        await requireReadable(owner(req), Key)
        const { Body, ContentType } = await readObject(Key)
        if (!Body) throw new AppError(404, "File body is unavailable")
        res.setHeader("Content-Type", ContentType || "application/octet-stream")
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin")
        await pipeline(Body as Readable, res)
    }
    downloadFile = async (req: AuthenticatedRequest, res: Response) =>{
        const Key = fileKey(req.query.key)
        await requireReadable(owner(req), Key)
        const { Body, ContentType } = await readObject(Key)
        if (!Body) throw new AppError(404, "File body is unavailable")
        res.setHeader("Content-Type", ContentType || "application/octet-stream")
        const filename = (Key.split("/").pop() || "download").replace(/[^\w.-]/g, "_")
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`)
        await pipeline(Body as Readable, res)
    }
    getPresignedUrl = async (req: AuthenticatedRequest, res: Response) =>{
        const Key = fileKey(req.query.key)
        await requireReadable(owner(req), Key)
        const url = await createPresignedGetLink({ Key })
        return res.json({ message: "Done", data: { url } })
    }
    deleteFile = async (req: AuthenticatedRequest, res: Response) =>{
        const Key = fileKey(req.query.key)
        requireOwner(owner(req), Key)
        await requireUnused(Key)
        await deleteFile(Key)
        return res.json({ message: "Deleted" })
    }
    deleteFiles = async (req: AuthenticatedRequest, res: Response) =>{
        const keys = req.body.Keys as string[]
        for (const Key of keys) { requireOwner(owner(req), Key); await requireUnused(Key)}
        const result = await deleteFiles(keys)
        if (result.Errors?.length) throw new AppError(502, "Some files could not be deleted")
        return res.json({ message: "Deleted", data: result })
    }
}
export default new StorageController()
