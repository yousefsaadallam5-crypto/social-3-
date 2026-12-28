import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getMessaging, getToken, isSupported, onMessage, deleteToken } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging.js";

let messaging;
let currentToken;
let unsubscribe;
export async function enablePush(config, vapidKey, api, onAlert) {
    if (!("serviceWorker" in navigator) || !await isSupported()) throw new Error("Firebase Messaging is unavailable in this browser");
    if (!config.apiKey || !config.projectId || !config.messagingSenderId || !config.appId) throw new Error("Incomplete Firebase web config");
    if (await Notification.requestPermission() !== "granted") throw new Error("Notification permission denied");
    const app = getApps()[0] || initializeApp(config);
    if (app.options.projectId !== config.projectId) throw new Error("Reload the demo before switching Firebase projects");
    const registration = await navigator.serviceWorker.register("./firebase-messaging-sw.js?config=" + encodeURIComponent(JSON.stringify(config)));
    await navigator.serviceWorker.ready;
    messaging = getMessaging(app);
    currentToken = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration });
    if (!currentToken) throw new Error("FCM did not issue a token");
    await api("/users/fcm-token", "POST", { token: currentToken });
    unsubscribe?.();
    unsubscribe = onMessage(messaging, onAlert);
    return currentToken;
}
export async function disablePush(api) {
    if (currentToken) {
        await api("/users/fcm-token", "DELETE", { token: currentToken });
        await deleteToken(messaging);
    }
    unsubscribe?.();
    currentToken = undefined;
}
