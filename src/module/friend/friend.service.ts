import { AppError } from "../../common/utils/app-error"
import { User } from "../user/user.model"
import { NotificationType } from "../notification/notification.model"
import { createNotification } from "../notification/notification.service"
import { FriendRequest, FriendStatus } from "./friend.model"

export const pairKey = (a: string, b: string) => [a.toLowerCase(), b.toLowerCase()].sort().join(":")

export const sendFriendRequest = async (senderId: string, recipientId: string) =>{
    if (senderId.toLowerCase() === recipientId.toLowerCase()) throw new AppError(400, "You cannot add yourself")
    if (!await User.exists({ _id: recipientId, isVerified: true })) throw new AppError(404, "User not found")
    const key = pairKey(senderId, recipientId)
    const existing = await FriendRequest.findOne({ pairKey: key })
    if (existing && existing.status !== FriendStatus.REJECTED) throw new AppError(409, "Friend request or friendship already exists")
    const request = existing
        ? await FriendRequest.findOneAndUpdate({ _id: existing._id, status: FriendStatus.REJECTED },
            { $set: { senderId, recipientId, status: FriendStatus.PENDING } }, { returnDocument: "after" })
        : await FriendRequest.create({ senderId, recipientId, pairKey: key })
    if (!request) throw new AppError(409, "Friend request already exists")
    await createNotification({ recipient_id: recipientId, sender_id: senderId, type: NotificationType.FRIEND_REQUEST, target_id: request._id })
    return request
}

export const processFriendRequest = async (recipientId: string, requestId: string, action: "accept" | "reject") =>{
    const status = action === "accept" ? FriendStatus.ACCEPTED : FriendStatus.REJECTED
    const request = await FriendRequest.findOneAndUpdate(
        { _id: requestId, recipientId, status: FriendStatus.PENDING }, { $set: { status } }, { returnDocument: "after"}
    )
    if (!request) throw new AppError(404, "Pending friend request not found")
    if (action === "accept") {
        await createNotification({ recipient_id: request.senderId, sender_id: recipientId, type: NotificationType.FRIEND_ACCEPTED, target_id: request._id })
    }
    return request
}

const publicFields = "firstName lastName username profilePicture"
export const listRequests = (userId: string, skip: number, limit: number) =>
    FriendRequest.find({ $or: [{ recipientId: userId }, { senderId: userId }], status: FriendStatus.PENDING })
        .populate("senderId", publicFields).populate("recipientId", publicFields)
        .sort({ createdAt: -1 }).skip(skip).limit(limit)
export const listFriends = (userId: string, skip: number, limit: number) =>
    FriendRequest.find({ $or: [{ recipientId: userId }, { senderId: userId }], status: FriendStatus.ACCEPTED })
        .populate("senderId", publicFields).populate("recipientId", publicFields)
        .sort({ updatedAt: -1 }).skip(skip).limit(limit)
export const getFriendIds = async (userId: string) =>{
    const friends = await FriendRequest.find({ $or: [{ recipientId: userId }, { senderId: userId }], status: FriendStatus.ACCEPTED })
        .select("senderId recipientId").lean()
    return friends.map(f => String(f.senderId) === userId ? f.recipientId : f.senderId)
}
export const removeFriend = async (userId: string, targetId: string) =>{
    const result = await FriendRequest.deleteOne({ pairKey: pairKey(userId, targetId), status: FriendStatus.ACCEPTED })
    if (!result.deletedCount) throw new AppError(404, "Friendship not found")
}
