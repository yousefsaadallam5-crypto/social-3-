import { Router } from "express"
import { authentication, validate } from "../../common/middleware"
import { createPostSchema, updatePostSchema } from "./post.validation"
import * as controller from "./post.controller"

export const postRoutes = Router()

postRoutes.use(authentication)
postRoutes.get("/feed", controller.feed)
postRoutes.get("/", controller.feed)
postRoutes.post("/", validate(createPostSchema), controller.create)
postRoutes.get("/:id", controller.get)
postRoutes.patch("/:id", validate(updatePostSchema), controller.update)
postRoutes.delete("/:id", controller.remove)
