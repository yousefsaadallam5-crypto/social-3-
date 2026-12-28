import mongoose, { Schema, Types } from "mongoose"

export enum NotificationType {
    FRIEND_REQUEST = "friend_request",
    FRIEND_ACCEPTED = "friend_accepted",
    FOLLOW = "follow",
    LIKE = "like",
    COMMENT = "comment"
}

export interface INotification {
    notification_id: Types.ObjectId
    recipient_id: Types.ObjectId
    sender_id: Types.ObjectId
    type: NotificationType
    target_id: Types.ObjectId
    is_read: boolean
    created_at: Date
}

const notificationSchema = new Schema<INotification>({
    notification_id: { type: Schema.Types.ObjectId, default: () => new Types.ObjectId(), required: true, unique: true, immutable: true },
    recipient_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    sender_id: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: Object.values(NotificationType), required: true },
    target_id: { type: Schema.Types.ObjectId, required: true },
    is_read: { type: Boolean, default: false, required: true },
    created_at: { type: Date, default: Date.now, required: true, immutable: true }
}, { collection: "notifications", versionKey: false })
notificationSchema.index({ recipient_id: 1, created_at: -1, _id: -1 })
notificationSchema.index({ recipient_id: 1, is_read: 1 })
export const Notification = mongoose.model<INotification>("Notification", notificationSchema)
