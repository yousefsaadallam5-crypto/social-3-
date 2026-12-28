import Joi from "joi"

export const updateProfileSchema = Joi.object({
    firstName: Joi.string().trim().min(2).max(30),
    lastName: Joi.string().trim().min(2).max(30),
    username: Joi.string().alphanum().min(3).max(20),
    bio: Joi.string().max(200).allow(""),
    profilePicture: Joi.string().uri({ scheme: ["http", "https"] }).allow("")
}).min(1)

export const privacySchema = Joi.object({
    privacy: Joi.string().valid("public", "private").required()
})