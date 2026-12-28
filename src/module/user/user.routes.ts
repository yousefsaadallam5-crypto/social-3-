import { Router } from "express"
import Joi from "joi"
import * as userController from "./user.controller"
import { authentication, validate } from "../../common/middleware"
import { updateProfileSchema, privacySchema } from "./user.validation"
import { cloudFileUpload, fileValidation } from "../../common/utils/multer"

const router = Router()
router.use(authentication)
router.get("/profile", userController.getProfile)
router.patch("/profile", validate(updateProfileSchema), userController.updateProfile)
router.delete("/profile", userController.deleteAccount)
router.get("/search", userController.searchUsers)
router.get("/suggestions", userController.getSuggestions)
router.post("/:id/follow", userController.followUser)
router.delete("/:id/follow", userController.unfollowUser)
router.patch("/privacy", validate(privacySchema), userController.updatePrivacy)
router.patch("/profile-image", cloudFileUpload({ validation: fileValidation.image, maxSizeMB: 2 }).single("image"), userController.updateProfileImage)
router.patch("/profile-image/presigned", validate(Joi.object({ Key: Joi.string().max(1024).required() })), userController.setPresignedProfileImage)
const tokenSchema = Joi.object({ token: Joi.string().trim().min(10).max(4096).required() })
router.post("/fcm-token", validate(tokenSchema), userController.storeFCMToken)
router.delete("/fcm-token", validate(tokenSchema), userController.removeFCMToken)
export const userRoutes = router
