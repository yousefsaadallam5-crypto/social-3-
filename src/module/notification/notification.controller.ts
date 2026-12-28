import { Response } from "express"
import { AuthenticatedRequest } from "../../common/interface"
import { idParam, pageOptions } from "../../common/middleware"
import { successResponse } from "../../common/utils"
import * as service from "./notification.service"

export const list = async (req: AuthenticatedRequest, res: Response) =>{
    const { skip, limit, page } = pageOptions(req.query);
    return successResponse(res, "Notifications retrieved", { ...await service.listNotifications(req.user!.userId, skip, limit), page, limit })
}
export const markRead = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, "Notification marked as read", await service.markRead(req.user!.userId, idParam(req.params.id)))
export const markAllRead = async (req: AuthenticatedRequest, res: Response) =>{
    const result = await service.markAllRead(req.user!.userId)
    return successResponse(res, "Notifications marked as read", { modifiedCount: result.modifiedCount })
}
