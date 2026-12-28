import { Types } from "mongoose"
import { Notification, NotificationType } from "./notification.model"
import { AppError } from "../../common/utils/app-error"
import { sendPushNotification } from "../../common/utils/firebase/firebase.service"

const messages: Record<NotificationType, string> ={
    friend_request: "You received a friend request.",
    friend_accepted: "Your friend request was accepted.",
    follow: "Someone followed you.",
    like: "Someone liked your post.",
    comment: "Someone commented on your post."
}

export const createNotification = async (input: {
    recipient_id: string | Types.ObjectId; sender_id: string | Types.ObjectId;
    type: NotificationType; target_id: string | Types.ObjectId
}) =>{
    if (String(input.recipient_id) === String(input.sender_id)) return null
    const notification = await Notification.create(input)
    void sendPushNotification(String(input.recipient_id), "Social App", messages[input.type], {
        notification_id: String(notification.notification_id),
        type: input.type,
        target_id: String(input.target_id)
    }).catch(() => console.warn("Push notification delivery failed"))
    return notification
}

export const listNotifications = async (recipientId: string, skip: number, limit: number) =>{
    const [items, total, unread] = await Promise.all([
        Notification.find({ recipient_id: recipientId }).sort({ created_at: -1, _id: -1 }).skip(skip).limit(limit)
            .populate("sender_id", "firstName lastName username profilePicture").lean(),
        Notification.countDocuments({ recipient_id: recipientId }),
        Notification.countDocuments({ recipient_id: recipientId, is_read: false })
    ])
    return { items, total, unread }
}

export const markRead = async (recipientId: string, notificationId: string) =>{
    const notification = await Notification.findOneAndUpdate(
        { notification_id: notificationId, recipient_id: recipientId }, { $set: { is_read: true } }, { returnDocument: "after" }
    )
    if (!notification) throw new AppError(404, "Notification not found")
    return notification
}
export const markAllRead = async (recipientId: string) =>
    Notification.updateMany({ recipient_id: recipientId, is_read: false }, { $set: { is_read: true } })
