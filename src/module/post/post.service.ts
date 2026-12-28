import { AppError } from "../../common/utils/app-error"
import { AccountPrivacy } from "../../common/enums"
import { User } from "../user/user.model"
import { getFriendIds } from "../friend/friend.service"
import { FriendRequest, FriendStatus } from "../friend/friend.model"
import { pairKey } from "../friend/friend.service"
import { Post, PostPrivacy } from "./post.model"
import { confirmUploadedFile } from "../../common/utils/s3"

interface PostInput { content?: string; attachments?: string[]; privacy?: PostPrivacy; }
const authorFields = "username firstName lastName profilePicture"
export const createPost = async (userId: string, data: PostInput) =>{
    await Promise.all((data.attachments ?? []).map(key => confirmUploadedFile(userId, key, "post")))
    const post = await Post.create({ ...data, authorId: userId })
    return post.populate("authorId", authorFields)
}
export const updatePost = async (userId: string, postId: string, data: PostInput) =>{
    const post = await Post.findOne({ _id: postId, authorId: userId })
    if (!post) throw new AppError(404, "Post not found")
    if (data.attachments) {
        await Promise.all(data.attachments.filter(key => !post.attachments.includes(key)).map(key => confirmUploadedFile(userId, key, "post")))
        post.attachments = data.attachments
    }
    if (data.content !== undefined) post.content = data.content
    if (data.privacy !== undefined) post.privacy = data.privacy
    if (!post.content.trim() && !post.attachments.length) throw new AppError(400, "A post needs text or an attachment")
    await post.save()
    return post.populate("authorId", authorFields)
}
export const deletePost = async (userId: string, postId: string) =>{
    const result = await Post.deleteOne({ _id: postId, authorId: userId })
    if (!result.deletedCount) throw new AppError(404, "Post not found")
}
export const canViewPost = async (userId: string, post: { authorId: unknown; privacy: PostPrivacy }) =>{
    const authorId = String(post.authorId)
    if (authorId === userId) return true
    if (post.privacy === PostPrivacy.PRIVATE) return false
    const [author, friendship] = await Promise.all([
        User.findOne({ _id: authorId, isVerified: true }).select("privacy followers").lean(),
        FriendRequest.exists({ pairKey: pairKey(userId, authorId), status: FriendStatus.ACCEPTED })
    ])
    if (!author) return false
    if (post.privacy === PostPrivacy.FRIENDS) return Boolean(friendship)
    return author.privacy === AccountPrivacy.PUBLIC || Boolean(friendship) || author.followers.some(id => String(id) === userId)
}
export const getPost = async (userId: string, postId: string) =>{
    const post = await Post.findById(postId)
    if (!post || !await canViewPost(userId, post)) throw new AppError(404, "Post not found")
    return post.populate("authorId", authorFields)
}
export const getFeed = async (userId: string, skip: number, limit: number) =>{
    const friendIds = await getFriendIds(userId)
    const visibleAuthors = await User.find({
        isVerified: true,
        $or: [{ privacy: AccountPrivacy.PUBLIC }, { followers: userId }, { _id: { $in: friendIds } }]
    }).distinct("_id")
    const filter = { $or: [
        { authorId: userId },
        { authorId: { $in: visibleAuthors }, privacy: PostPrivacy.PUBLIC },
        { authorId: { $in: friendIds }, privacy: PostPrivacy.FRIENDS }
    ] }
    const [items, total] = await Promise.all([
        Post.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).populate("authorId", authorFields),
        Post.countDocuments(filter)
    ])
    return { items, total }
}
