import mongoose, { Schema, Types } from "mongoose"
export enum PostPrivacy { PUBLIC = "public", FRIENDS = "friends", PRIVATE = "private" }
export interface IPost {
    authorId: Types.ObjectId
    content: string
    attachments: string[]
    privacy: PostPrivacy
    createdAt: Date
    updatedAt: Date
}
const postSchema = new Schema<IPost>({
    authorId: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    content: { type: String, trim: true, maxlength: 5000, default: "" },
    attachments: { type: [String], default: [], validate: (keys: string[]) => keys.length <= 5 },
    privacy: { type: String, enum: Object.values(PostPrivacy), default: PostPrivacy.PUBLIC }
}, { timestamps: true, collection: "posts" })
postSchema.pre("validate", function(){
    if (!this.content?.trim() && !this.attachments?.length) this.invalidate("content", "A post needs text or an attachment")
})
postSchema.index({ authorId: 1, createdAt: -1 })
postSchema.index({ privacy: 1, createdAt: -1 })
export const Post = mongoose.model<IPost>("Post", postSchema)
