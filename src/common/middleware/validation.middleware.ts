import { RequestHandler } from "express"
import Joi from "joi"
import { AppError } from "../utils/app-error"

export const objectId = Joi.string().hex().length(24)
export const validate = (schema: Joi.ObjectSchema): RequestHandler => (req, _res, next) =>{
    const { error, value } = schema.required().validate(req.body ?? {}, { abortEarly: false })
    if (error) return next(new AppError(400, error.details.map(d => d.message).join("; ")))
    req.body = value
    next()
}
export const pageOptions = (query: Record<string, unknown>) =>{
    const { error, value } = Joi.object({
        page: Joi.number().integer().min(1).max(10000).default(1),
        limit: Joi.number().integer().min(1).max(50).default(20)
    }).validate(query, { allowUnknown: true })
    if (error) throw new AppError(400, error.message)
    return { page: Number(value.page), limit: Number(value.limit), skip: (value.page - 1) * value.limit}
}
export const idParam = (id: unknown): string =>{
    const { error, value } = objectId.required().validate(id)
    if (error) throw new AppError(400, "Invalid ID")
    return String(value).toLowerCase()
}
