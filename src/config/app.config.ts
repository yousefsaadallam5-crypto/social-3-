import express, { Request, Response, NextFunction } from "express"
import path from "node:path"
import cors from "cors"
import helmet from "helmet"
import { rateLimit } from "express-rate-limit"

import { authRoutes } from "../module/auth"
import { userRoutes } from "../module/user"
import { storageRouter } from "../module/storage"
import { postRoutes } from "../module/post"
import { friendRoutes } from "../module/friend"
import { notificationRoutes } from "../module/notification"
import { errorHandler } from "../common/middleware"

const app = express()

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            scriptSrc: ["'self'", "https://www.gstatic.com"],
            connectSrc: ["'self'", "https://*.amazonaws.com", "https://*.googleapis.com", "https://*.firebaseinstallations.googleapis.com"],
            workerSrc: ["'self'"],
            imgSrc: ["'self'", "data:", "blob:", "https://*.amazonaws.com"]
        }
    }
}))
app.use(cors())
app.use(express.json())
app.use(express.urlencoded({ extended: true }))
app.use("/uploads/local", express.static(path.resolve("./uploads/local")))
app.use("/demo", express.static(path.resolve("./frontend"), {
    setHeaders: (res) => res.setHeader("Service-Worker-Allowed", "/demo/")
}))
const limiter = (limit: number) => rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    message: { success: false, message: "Too many requests, please try again later" }
})
app.use(limiter(300))
app.use(["/api/v1/auth/login", "/api/v1/auth/signup", "/api/v1/auth/confirm-email", "/api/v1/auth/resend-code"], limiter(20))

app.get("/", (req: Request, res: Response, next: NextFunction) =>{
    res.status(200).json({
        message: "hello"
    })
})

app.use("/api/v1/auth", authRoutes)
app.use("/api/v1/users", userRoutes)
app.use("/api/v1/storage", storageRouter)
app.use("/api/v1/posts", postRoutes)
app.use("/api/v1/friends", friendRoutes)
app.use("/api/v1/notifications", notificationRoutes)
app.use((_req, res) => res.status(404).json({ success: false, message: "Route not found" }))
app.use(errorHandler)

export default app