import { Response } from "express"
import { AuthenticatedRequest } from "../../common/interface"
import { idParam, pageOptions } from "../../common/middleware"
import { successResponse } from "../../common/utils"
import * as service from "./post.service"

export const create = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, "Post created", await service.createPost(req.user!.userId, req.body), 201)
export const update = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, "Post updated", await service.updatePost(req.user!.userId, idParam(req.params.id), req.body))
export const remove = async (req: AuthenticatedRequest, res: Response) => {
    await service.deletePost(req.user!.userId, idParam(req.params.id))
    return successResponse(res, "Post deleted")
}
export const get = async (req: AuthenticatedRequest, res: Response) =>
    successResponse(res, "Post retrieved", await service.getPost(req.user!.userId, idParam(req.params.id)))
export const feed = async (req: AuthenticatedRequest, res: Response) =>{
    const { page, skip, limit } = pageOptions(req.query)
    return successResponse(res, "Feed retrieved", { ...await service.getFeed(req.user!.userId, skip, limit), page, limit })
}
