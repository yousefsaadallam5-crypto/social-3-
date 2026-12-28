import jwt from "jsonwebtoken"
import { config } from "../../config/config.services"

export const generateAccessToken = (userId: string, role: string) =>
    jwt.sign({ userId, role, type: "access" }, config.jwtAccessSecret, { expiresIn: "15m" })

export const generateRefreshToken = (userId: string) =>
    jwt.sign({ userId, type: "refresh" }, config.jwtRefreshSecret, { expiresIn: "7d" })