import { Request, Response, NextFunction } from "express"
import jwt from "jsonwebtoken"
import { config } from "../../config/config.services"
import { AuthenticatedRequest } from "../interface"
import { User } from "../../module/user/user.model"

export const authentication = async (req: Request, res: Response, next: NextFunction) =>{
    const match = req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)
    if (!match) return res.status(401).json({ success: false, message: "Authentication required" })
    let userId: string
    try {
        const decoded = jwt.verify(match[1], config.jwtAccessSecret, { algorithms: ["HS256"] })
        if (typeof decoded === "string" || typeof decoded.userId !== "string" || !/^[a-f\d]{24}$/i.test(decoded.userId) ||
            !decoded.role || (decoded.type && decoded.type !== "access")) throw new Error()
        userId = decoded.userId
    } catch {
        return res.status(401).json({ success: false, message: "Invalid or expired token" });
    }
    const user = await User.findOne({ _id: userId, isVerified: true }).select("role");
    if (!user) return res.status(401).json({ success: false, message: "Account unavailable" });
    (req as AuthenticatedRequest).user = { userId: String(user._id), role: user.role };
    next();
};
