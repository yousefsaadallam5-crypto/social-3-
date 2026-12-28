import mongoose, { Schema, Types } from "mongoose"
export enum FriendStatus { PENDING = "pending", ACCEPTED = "accepted", REJECTED = "rejected"}
export interface IFriendRequest {
    senderId: Types.ObjectId
    recipientId: Types.ObjectId
    pairKey: string
    status: FriendStatus
    createdAt: Date
    updatedAt: Date
}
const friendSchema = new Schema<IFriendRequest>({
    senderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    recipientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    pairKey: { type: String, required: true, unique: true, immutable: true },
    status: { type: String, enum: Object.values(FriendStatus), default: FriendStatus.PENDING }
}, { timestamps: true, collection: "friend_requests" })
friendSchema.index({ recipientId: 1, status: 1 })
friendSchema.index({ senderId: 1, status: 1 })
export const FriendRequest = mongoose.model<IFriendRequest>("FriendRequest", friendSchema)
