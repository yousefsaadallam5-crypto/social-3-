import { Router } from "express"
import Joi from "joi"
import * as authController from "./auth.controller"
import { signupSchema, loginSchema } from "./auth.validation"
import { validate } from "../../common/middleware"
const router = Router()
router.post("/signup", validate(signupSchema), authController.signup)
router.post("/confirm-email", validate(Joi.object({
    email: Joi.string().email().required(), code: Joi.string().pattern(/^\d{6}$/).required()
})), authController.confirmEmail)
router.post("/login", validate(loginSchema), authController.login)
router.post("/refresh", validate(Joi.object({ refreshToken: Joi.string().required() })), authController.refresh)
router.post("/resend-code", validate(Joi.object({ email: Joi.string().email().required() })), authController.resendCode)
export const authRoutes = router
