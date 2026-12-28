import { Request, Response, NextFunction } from "express"
import { AppError } from "../utils/app-error"

export const errorHandler = (err: Error & { code?: number | string; status?: number }, _req: Request, res: Response, next: NextFunction) =>{
    if (res.headersSent) return next(err)
    let status = 500
    let message = "Internal Server Error"
    if (err instanceof AppError) { status = err.statusCode; message = err.message}
    else if (err.name === "ValidationError" || err.name === "CastError" || err.name === "MulterError") {
        status = 400; message = err.message
    } else if (err.code === 11000) { status = 409; message = "This record already exists"}
    else if (err.status === 400 || err.status === 413) { status = err.status; message = "Invalid request body" }
    else { console.error(err.name, err.message); }
    return res.status(status).json({ success: false, message })
}
