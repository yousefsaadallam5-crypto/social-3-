const { S3Client, HeadObjectCommand, PutObjectTaggingCommand } = require("@aws-sdk/client-s3");
const client = new S3Client({});
const types = ["image/jpeg", "image/png", "image/webp", "video/mp4", "application/pdf"];

async function handler(event) {
    const results = [];
    for (const record of event.Records || []) {
        if (!record.eventName?.startsWith("ObjectCreated:")) continue;
        const Bucket = record.s3.bucket.name;
        const Key = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));
        const match = Key.match(/\/users\/[0-9a-f]{24}\/presigned\/(post|profile|general)\//i);
        if (!match) continue;
        const VersionId = record.s3.object.versionId;
        const object = await client.send(new HeadObjectCommand({ Bucket, Key, VersionId }));
        const type = object.ContentType || "";
        const max = match[1] === "profile" ? 2 * 1024 * 1024 : type === "video/mp4" ? 200 * 1024 * 1024 : 5 * 1024 * 1024;
        const accepted = types.includes(type) && (match[1] !== "profile" || type.startsWith("image/")) &&
            object.ContentLength > 0 && object.ContentLength <= max;
        const status = accepted ? "validated" : "rejected";
        await client.send(new PutObjectTaggingCommand({ Bucket, Key, VersionId, Tagging: { TagSet: [{ Key: "upload-status", Value: status }] } }));
        results.push({ key: Key, status });
    }
    return results;
}
exports.handler = handler;
