import Joi from "joi"
import { PostPrivacy } from "./post.model"
const fields = {
    content: Joi.string().trim().max(5000).allow(""),
    attachments: Joi.array().items(Joi.string().max(1024)).max(5).unique(),
    privacy: Joi.string().valid(...Object.values(PostPrivacy))
}
export const createPostSchema = Joi.object(fields).custom((value, helpers) =>
    value.content || value.attachments?.length ? value : helpers.message({ custom: "A post needs text or an attachment" }))
export const updatePostSchema = Joi.object(fields).min(1)
