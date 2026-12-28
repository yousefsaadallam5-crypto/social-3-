import { User } from "./user.model"
import { UpdateProfileData } from "./user.interface"
import { AccountPrivacy } from "../../common/enums"
import { uploadFile, deleteFile, deleteFolderByPrefix, userPrefix, belongsToUser, confirmUploadedFile } from "../../common/utils/s3"
import { AppError } from "../../common/utils/app-error"
import { Notification, NotificationType } from "../notification/notification.model"
import { createNotification } from "../notification/notification.service"
import { FriendRequest } from "../friend/friend.model"
import { sendFriendRequest } from "../friend/friend.service"
import { Post } from "../post/post.model"

export const getProfile = async (userId: string) =>{
    const user = await User.findById(userId)
        .select("-password -verificationCode -verificationCodeExpires")
    if (!user) throw new AppError(404, "User not found")
    return user
}

export const updateProfile = async (userId: string, data: UpdateProfileData) =>{
    if (data.username) {
        const existingUsername = await User.findOne({
            username: data.username.toLowerCase(),
            _id: { $ne: userId }
        })
        if (existingUsername) throw new AppError(409, "Username already exists")
    }
    const user = await User.findByIdAndUpdate(
        userId,
        { $set: data },
        { returnDocument: "after", runValidators: true }
    ).select("-password -verificationCode -verificationCodeExpires")
    if (!user) throw new AppError(404, "User not found")
    return user
}

export const deleteAccount = async (userId: string) =>{
    const user = await User.findByIdAndDelete(userId)
    if (!user) throw new AppError(404, "User not found")
    await Promise.all([
        User.updateMany({ $or: [{ followers: userId }, { following: userId }] }, { $pull: { followers: userId, following: userId } }),
        Post.deleteMany({ authorId: userId }),
        FriendRequest.deleteMany({ $or: [{ senderId: userId }, { recipientId: userId }] }),
        Notification.deleteMany({ $or: [{ sender_id: userId }, { recipient_id: userId }] })
    ])
    await deleteFolderByPrefix(userPrefix(userId)).catch(() => console.warn("Deleted account file cleanup failed"))
    return { message: "Account deleted successfully" }
}

export const searchUsers = async (search: string) =>{
    if (search.length > 80) throw new AppError(400, "Search is too long")
    const safeSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    return User.find({
        isVerified: true,
        $or: [
            { username: { $regex: safeSearch, $options: "i" } },
            { firstName: { $regex: safeSearch, $options: "i" } },
            { lastName: { $regex: safeSearch, $options: "i" } }
        ]
    }).select("firstName lastName username profilePicture privacy").limit(20)
}

export const getSuggestions = async (userId: string) =>{
    const currentUser = await User.findById(userId)
    if (!currentUser) throw new AppError(404, "User not found")
    const excludedUsers = [userId, ...currentUser.following.map(id => id.toString())]
    return User.find({
        _id: { $nin: excludedUsers },
        isVerified: true
    }).select("firstName lastName username profilePicture").limit(10)
}

export const followUser = async (userId: string, targetId: string) =>{
    if (userId === targetId) throw new AppError(400, "You cannot follow yourself")
    const targetUser = await User.findOne({ _id: targetId, isVerified: true })
    if (!targetUser) throw new AppError(404, "User not found")
    if (targetUser.privacy === AccountPrivacy.PRIVATE) {
        if (targetUser.followers.some(id => String(id) === userId)) return { message: "You already follow this user" }
        await sendFriendRequest(userId, targetId)
        return { message: "Friend request sent to private account" }
    }
    const result = await User.updateOne({ _id: userId }, { $addToSet: { following: targetId } })
    await User.updateOne({ _id: targetId }, { $addToSet: { followers: userId } })
    if (result.modifiedCount) await createNotification({ recipient_id: targetId, sender_id: userId, type: NotificationType.FOLLOW, target_id: userId })
    return { message: "User followed successfully" }
}

export const unfollowUser = async (userId: string, targetId: string) =>{
    if (userId === targetId) throw new AppError(400, "Invalid operation")
    if (!await User.exists({ _id: targetId })) throw new AppError(404, "User not found")
    await User.updateOne({ _id: userId }, { $pull: { following: targetId } })
    await User.updateOne({ _id: targetId }, { $pull: { followers: userId } })
    return { message: "User unfollowed successfully" }
}

export const updatePrivacy = async (userId: string, privacy: AccountPrivacy) =>{
    const user = await User.findByIdAndUpdate(
        userId,
        { privacy },
        { returnDocument: "after" }
    ).select("-password -verificationCode -verificationCodeExpires")
    if (!user) throw new AppError(404, "User not found")
    return user
}

export const updateProfileImage = async (userId: string, file: Express.Multer.File) =>{
    const user = await User.findById(userId)
    if (!user) throw new AppError(404, "User not found")

    const profileImage = await uploadFile({
        path: `users/${userId}/profile`,
        file
    })
    const oldProfileImage = user.profileImage

    user.profileImage = profileImage
    user.profilePicture = profileImage
    await user.save()

    if (oldProfileImage && belongsToUser(userId, oldProfileImage) && oldProfileImage !== profileImage) {
        await deleteFile(oldProfileImage).catch(() => console.warn("Old profile image cleanup failed"))
    }

    return { profileImage }
}

export const setPresignedProfileImage = async (userId: string, key: string) =>{
    await confirmUploadedFile(userId, key, "profile")
    const user = await User.findById(userId)
    if (!user) throw new AppError(404, "User not found")
    const old = user.profileImage
    user.profileImage = key
    user.profilePicture = key
    await user.save()
    if (old && old !== key && belongsToUser(userId, old)) {
        await deleteFile(old).catch(() => console.warn("Old profile image cleanup failed"))
    }
    return { profileImage: key }
}

export const storeFCMToken = async (userId: string, token: string) =>{
    await User.updateMany({ _id: { $ne: userId }, fcmTokens: token }, { $pull: { fcmTokens: token } })
    const user = await User.findById(userId).select("+fcmTokens")
    if (!user) throw new AppError(404, "User not found")
    if (!user.fcmTokens.includes(token)) {
        await User.updateOne({ _id: userId, fcmTokens: { $ne: token } }, { $push: { fcmTokens: { $each: [token], $slice: -20}}})
    }
}
export const removeFCMToken = async (userId: string, token: string) =>{
    await User.updateOne({ _id: userId }, { $pull: { fcmTokens: token}})
}
