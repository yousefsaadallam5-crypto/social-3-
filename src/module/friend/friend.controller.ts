import { Response } from "express"
import { AuthenticatedRequest } from "../../common/interface"
import { idParam, pageOptions } from "../../common/middleware"
import { successResponse } from "../../common/utils"
import * as service from "./friend.service"
export const send = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, "Friend request sent", await service.sendFriendRequest(req.user!.userId, idParam(req.params.id)), 201)
export const process = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, "Friend request processed", await service.processFriendRequest(req.user!.userId, idParam(req.params.id), req.body.action))
export const requests = async (req: AuthenticatedRequest, res: Response) =>{
    const { skip, limit } = pageOptions(req.query)
    return successResponse(res, "Friend requests", await service.listRequests(req.user!.userId, skip, limit))
}
export const friends = async (req: AuthenticatedRequest, res: Response) =>{
    const { skip, limit } = pageOptions(req.query)
    return successResponse(res, "Friends", await service.listFriends(req.user!.userId, skip, limit))
}
export const remove = async (req: AuthenticatedRequest, res: Response) =>{
    await service.removeFriend(req.user!.userId, idParam(req.params.id))
    return successResponse(res, "Friend removed")
}
