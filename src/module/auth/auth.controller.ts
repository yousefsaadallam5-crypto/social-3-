import { Request, Response } from "express"
import * as authService from "./auth.service"
import { successResponse } from "../../common/utils"
export const signup = async (req: Request, res: Response) =>
    successResponse(res, (await authService.signup(req.body)).message, undefined, 201)
export const confirmEmail = async (req: Request, res: Response) =>
    successResponse(res, (await authService.confirmEmail(req.body.email, req.body.code)).message)
export const login = async (req: Request, res: Response) =>
    successResponse(res, "Login successful", await authService.login(req.body))
export const refresh = async (req: Request, res: Response) =>
    successResponse(res, "Token refreshed", await authService.refresh(req.body.refreshToken))
export const resendCode = async (req: Request, res: Response) =>
    successResponse(res, (await authService.resendCode(req.body.email)).message)
