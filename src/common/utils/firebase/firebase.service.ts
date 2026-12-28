import { applicationDefault, getApps, initializeApp } from "firebase-admin/app"
import { getMessaging } from "firebase-admin/messaging"
import { config } from "../../../config/config.services"
import { User } from "../../../module/user/user.model"

export async function sendPushNotification(recipientId: string, title: string, body: string, data: Record<string, string>){
    if (!config.firebaseEnabled) return
    const user = await User.findById(recipientId).select("+fcmTokens").lean()
    if (!user?.fcmTokens?.length) return
    const app = getApps()[0] ?? initializeApp({ credential: applicationDefault(), projectId: config.firebaseProjectId || undefined })
    const tokens = user.fcmTokens
    const result = await getMessaging(app).sendEachForMulticast({
        tokens, notification: { title, body }, data
    })
    const invalidTokens = result.responses.flatMap((response, index) =>
        ["messaging/registration-token-not-registered", "messaging/invalid-registration-token"].includes(response.error?.code ?? "")
            ? [tokens[index]] : [])
    if (invalidTokens.length) await User.updateOne({ _id: recipientId }, { $pull: { fcmTokens: { $in: invalidTokens } } })
    const failures = result.failureCount - invalidTokens.length
    if (failures > 0) console.warn("Some FCM messages could not be delivered:", failures)
}
