import { Response } from "express"
import { AuthenticatedRequest } from "../../common/interface"
import { successResponse } from "../../common/utils"
import { idParam } from "../../common/middleware"
import { AppError } from "../../common/utils/app-error"
import * as userService from "./user.service"

export const getProfile = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, "Profile retrieved", await userService.getProfile(req.user!.userId))
export const updateProfile = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, "Profile updated", await userService.updateProfile(req.user!.userId, req.body))
export const deleteAccount = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, (await userService.deleteAccount(req.user!.userId)).message)
export const searchUsers = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, "Search results", await userService.searchUsers(String(req.query.search || "")))
export const getSuggestions = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, "User suggestions", await userService.getSuggestions(req.user!.userId))
export const followUser = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, (await userService.followUser(req.user!.userId, idParam(req.params.id))).message)
export const unfollowUser = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, (await userService.unfollowUser(req.user!.userId, idParam(req.params.id))).message)
export const updatePrivacy = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, "Privacy updated", await userService.updatePrivacy(req.user!.userId, req.body.privacy))
export const updateProfileImage = async (req: AuthenticatedRequest, res: Response) =>{
    if (!req.file) throw new AppError(400, "Image is required")
    return successResponse(res, "Profile image updated", await userService.updateProfileImage(req.user!.userId, req.file))
}
export const setPresignedProfileImage = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, "Profile image updated", await userService.setPresignedProfileImage(req.user!.userId, req.body.Key))
export const storeFCMToken = async (req: AuthenticatedRequest, res: Response) =>{
    await userService.storeFCMToken(req.user!.userId, req.body.token)
    return successResponse(res, "FCM token saved")
}
export const removeFCMToken = async (req: AuthenticatedRequest, res: Response) =>{
    await userService.removeFCMToken(req.user!.userId, req.body.token)
    return successResponse(res, "FCM token removed")
}
