import jwt from "jsonwebtoken"
import { config } from "../../config/config.services"
import { AppError } from "../../common/utils/app-error"
import { randomInt } from "crypto"
import { User } from "../user/user.model"
import { hashPassword, comparePassword, generateAccessToken, generateRefreshToken, sendEmail } from "../../common/utils"
import { SignupData, LoginData } from "./auth.interface"

export const signup = async (data: SignupData) =>{
    const email = data.email.toLowerCase()
    const username = data.username.toLowerCase()
    const existingUser = await User.findOne({
        $or: [{ email }, { username }]
    })
    if (existingUser) {
        throw new AppError(409, "Email or username already exists")
    }

    const hashedPassword = await hashPassword(data.password)
    const verificationCode = randomInt(100000, 1000000).toString()
    const user = await User.create({
        ...data,
        email,
        username,
        password: hashedPassword,
        verificationCode,
        verificationCodeExpires: new Date(Date.now() + 10 * 60 * 1000)
    })

    try {
        await sendEmail(
            email,
            "Social App Email Verification",
            `<h2>Your verification code is: ${verificationCode}</h2>`
        )
    } catch (error) {
        console.error("Verification email failed", (error as Error).message)
        await User.deleteOne({ _id: user._id })
        throw new AppError(502, "Could not send the verification email. Please try again.")
    }

    return { message: "Account created. Please verify your email." }
}

export const confirmEmail = async (email: string, code: string) =>{
    const user = await User.findOne({
        email: email.toLowerCase(),
        verificationCode: code,
        verificationCodeExpires: { $gt: new Date()}
    })
    if (!user) {
        throw new AppError(400, "Invalid or expired verification code")
    }
    user.isVerified = true
    user.verificationCode = undefined
    user.verificationCodeExpires = undefined
    await user.save()
    return { message: "Email verified successfully" }
}

export const login = async (data: LoginData) =>{
    const user = await User.findOne({ email: data.email.toLowerCase() })
    if (!user) {
        throw new AppError(401, "Invalid email or password")
    }
    if (!await comparePassword(data.password, user.password)){
        throw new AppError(401, "Invalid email or password")
    }
    if (!user.isVerified){
        throw new AppError(403, "Please verify your email first")
    }

    const accessToken = generateAccessToken(user.id, user.role)
    const refreshToken = generateRefreshToken(user.id)
    return {
        accessToken,
        refreshToken,
        user: {
            id: user.id,
            firstName: user.firstName,
            lastName: user.lastName,
            username: user.username,
            email: user.email
        }
    }
}
export const refresh = async (refreshToken: string) =>{
    let userId: string
    try {
        const payload = jwt.verify(refreshToken, config.jwtRefreshSecret, { algorithms: ["HS256"] })
        if (typeof payload === "string" || typeof payload.userId !== "string" || payload.role ||
            (payload.type && payload.type !== "refresh")) throw new Error()
        userId = payload.userId
    } catch { throw new AppError(401, "Invalid or expired refresh token")}
    const user = await User.findOne({ _id: userId, isVerified: true})
    if (!user) throw new AppError(401, "Account unavailable")
    return { accessToken: generateAccessToken(user.id, user.role), refreshToken: generateRefreshToken(user.id)}
}
export const resendCode = async (email: string) =>{
    const user = await User.findOne({ email: email.toLowerCase(), isVerified: false })
    if (user) {
        const code = randomInt(100000, 1000000).toString()
        user.verificationCode = code
        user.verificationCodeExpires = new Date(Date.now() + 10 * 60 * 1000)
        await user.save()
        await sendEmail(user.email, "Social App Email Verification", `<h2>Your verification code is: ${code}</h2>`)
            .catch(error => console.error("Verification email failed", (error as Error).message))
    }
    return { message: "If an unverified account exists, a verification code has been sent." }
}
