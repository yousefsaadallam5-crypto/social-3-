import { Router } from "express"
import { authentication } from "../../common/middleware"
import * as controller from "./notification.controller"

export const notificationRoutes = Router()
notificationRoutes.use(authentication)
notificationRoutes.get("/", controller.list)
notificationRoutes.patch("/read-all", controller.markAllRead)
notificationRoutes.patch("/:id/read", controller.markRead)
