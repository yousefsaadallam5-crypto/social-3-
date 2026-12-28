import { Router } from "express"
import Joi from "joi"
import { authentication, validate } from "../../common/middleware"
import * as controller from "./friend.controller"
export const friendRoutes = Router()
friendRoutes.use(authentication)
friendRoutes.get("/", controller.friends)
friendRoutes.get("/requests", controller.requests)
friendRoutes.post("/requests/:id", controller.send)
friendRoutes.patch("/requests/:id", validate(Joi.object({ action: Joi.string().valid("accept", "reject").required() })), controller.process)
friendRoutes.delete("/:id", controller.remove)
