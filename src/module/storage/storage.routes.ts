import Joi from "joi"
import { authentication, validate } from "../../common/middleware"
import { uploadTypes } from "../../common/utils/s3"
import { Router } from "express"
import storageController from "./storage.controller"
import { cloudFileUpload, localFileUpload, fileValidation, StorageEnum } from "../../common/utils/multer"

const router = Router()
router.use(authentication)

router.post(
    "/local",
    localFileUpload({ folder: "local" }).single("file"),
    storageController.localUpload
)

router.post(
    "/file",
    cloudFileUpload({ validation: fileValidation.image }).single("file"),
    storageController.uploadFile
)

router.post(
    "/files",
    cloudFileUpload({ validation: fileValidation.image }).array("files", 5),
    storageController.uploadFiles
)

router.post(
    "/large",
    cloudFileUpload({
        storageApproach: StorageEnum.disk,
        validation: fileValidation.video,
        maxSizeMB: 200
    }).single("file"),
    storageController.uploadLargeFile
)

router.post("/presigned-upload", validate(Joi.object({
    originalname: Joi.string().max(255).required(),
    ContentType: Joi.string().valid(...uploadTypes).required(),
    purpose: Joi.string().valid("general", "post", "profile").default("general")
})), storageController.presignedUpload)
router.post("/presigned-confirm", validate(Joi.object({ Key: Joi.string().max(1024).required() })), storageController.confirmUpload)
router.get("/get", storageController.getFile)
router.get("/download", storageController.downloadFile)
router.get("/presigned-get", storageController.getPresignedUrl)
router.delete("/file", storageController.deleteFile)
router.delete("/files", validate(Joi.object({ Keys: Joi.array().items(Joi.string().max(1024)).min(1).max(100).required() })), storageController.deleteFiles)

export default router
