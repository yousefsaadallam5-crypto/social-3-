const $ = id => document.getElementById(id);
const state = { accessToken: "", refreshToken: "", userId: "", profile: null, firebase: null };
const status = message => { $("status").textContent = message; };
async function api(path, method = "GET", body, retry = true) {
    const headers = { ...(state.accessToken ? { Authorization: "Bearer " + state.accessToken } : {}), ...(body ? {"Content-Type": "application/json"} : {}) };
    const response = await fetch("/api/v1" + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (response.status === 401 && state.refreshToken && retry && !path.startsWith("/auth/")) {
        try {
            Object.assign(state, await api("/auth/refresh", "POST", { refreshToken: state.refreshToken }, false));
        } catch (error) {
            clearSession();
            throw new Error("Session expired. Please log in again.");
        }
        return api(path, method, body, false);
    }
    const json = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(json.message || "Request failed");
    return json.data;
}
function safe(action, button) {
    return async event => {
        event?.preventDefault();
        if (button) button.disabled = true;
        try { await action(event); }
        catch (error) { status(error.message || "Unexpected error"); }
        finally { if (button) button.disabled = false; }
    };
}
function form(id, action) {
    const el = $(id);
    el.addEventListener("submit", safe(() => action(Object.fromEntries(new FormData(el))), el.querySelector("button")));
}
function click(id, action) { $(id).addEventListener("click", safe(action, $(id))); }
function button(label, action) {
    const el = document.createElement("button"); el.textContent = label;
    el.className = "secondary"; el.addEventListener("click", safe(action, el)); return el;
}
function item(parent, heading, content) {
    const el = document.createElement("article"); el.className = "item";
    const strong = document.createElement("strong"); strong.textContent = heading; el.append(strong);
    if (content) { const p = document.createElement("p"); p.textContent = content; el.append(p); }
    parent.append(el); return el;
}
function showWorkspace(loggedIn) {
    $("auth").hidden = loggedIn;
    $("profile").hidden = $("workspace").hidden = !loggedIn;
    $("session").textContent = loggedIn ? "Signed in" : "Not signed in";
}
function clearSession() {
    Object.assign(state, { accessToken: "", refreshToken: "", userId: "", profile: null, firebase: null });
    for (const id of ["feed", "friend-requests", "notifications", "search-results"]) $(id).replaceChildren();
    showWorkspace(false);
}
async function upload(file, purpose) {
    const { url, Key } = await api("/storage/presigned-upload", "POST", { originalname: file.name, ContentType: file.type, purpose });
    const put = await fetch(url, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
    if (!put.ok) throw new Error("S3 upload failed");
    for (let i = 0; i < 5; i++) {
        try { await api("/storage/presigned-confirm", "POST", { Key }); return Key; }
        catch (error) {
            if (!error.message.includes("still being validated") || i === 4) throw error;
            await new Promise(resolve => setTimeout(resolve, 1200));
        }
    }
}
async function loadProfile() {
    state.profile = await api("/users/profile");
    state.userId = state.profile._id;
    $("profile-name").textContent = state.profile.firstName + " " + state.profile.lastName + " (@" + state.profile.username + ")";
    $("profile-form").elements.bio.value = state.profile.bio || "";
}
async function loadFeed() {
    const { items } = await api("/posts/feed");
    const root = $("feed"); root.replaceChildren();
    if (!items.length) item(root, "No posts yet", "Create your first post.");
    for (const post of items) {
        const el = item(root, (post.authorId?.username || "Unknown user") + " · " + post.privacy, post.content);
        for (const key of post.attachments || []) el.append(button("Open attachment", async () => {
            const { url } = await api("/storage/presigned-get?key=" + encodeURIComponent(key));
            const a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; a.textContent = "Open signed file"; el.append(a);
        }));
        if (post.authorId?._id === state.userId) {
            el.append(button("Edit", async () => {
                const content = prompt("Edit post", post.content);
                if (content === null) return;
                await api("/posts/" + post._id, "PATCH", { content }); await loadFeed(); status("Post updated");
            }), button("Delete", async () => {
                if (confirm("Delete this post?")) { await api("/posts/" + post._id, "DELETE"); await loadFeed(); status("Post deleted"); }
            }));
        }
    }
}
async function loadRequests() {
    const root = $("friend-requests"); root.replaceChildren();
    const requests = await api("/friends/requests");
    if (!requests.length) item(root, "No pending requests");
    for (const request of requests) {
        const incoming = request.recipientId?._id === state.userId;
        const other = incoming ? request.senderId : request.recipientId;
        const el = item(root, (incoming ? "From " : "Sent to ") + (other?.username || "Unknown"));
        if (incoming) for (const action of ["accept", "reject"]) el.append(button(action, async () => {
            await api("/friends/requests/" + request._id, "PATCH", { action });
            await Promise.all([loadRequests(), loadFeed()]); status("Friend request processed");
        }));
    }
}
async function loadNotifications() {
    const { items, unread } = await api("/notifications");
    $("unread").textContent = unread ? "(" + unread + " unread)" : "";
    const root = $("notifications"); root.replaceChildren();
    if (!items.length) item(root, "No notifications");
    for (const notification of items) {
        const el = item(root, (notification.sender_id?.username || "Someone") + " · " + notification.type.replaceAll("_", " "),
            new Date(notification.created_at).toLocaleString() + (notification.is_read ? " · Read" : " · Unread"));
        if (!notification.is_read) el.append(button("Mark read", async () => {
            await api("/notifications/" + notification.notification_id + "/read", "PATCH"); await loadNotifications();
        }));
    }
}
form("signup", async body => { await api("/auth/signup", "POST", body); status("Account created. Check your email for a verification code."); });
form("verify", async body => { await api("/auth/confirm-email", "POST", body); status("Email verified. You can log in."); });
form("login", async body => {
    const result = await api("/auth/login", "POST", body);
    state.accessToken = result.accessToken; state.refreshToken = result.refreshToken;
    await loadProfile(); showWorkspace(true);
    await Promise.all([loadFeed(), loadRequests(), loadNotifications()]); status("Logged in");
});
click("logout", async () => {
    try {
        if (state.firebase) await state.firebase.disablePush(api);
    } catch (error) {
        console.warn("Could not disable push notifications", error);
    }
    clearSession(); status("Logged out");
});
form("profile-form", async body => { await api("/users/profile", "PATCH", body); await loadProfile(); status("Profile updated"); });
form("profile-upload", async ({ file }) => { const Key = await upload(file, "profile"); await api("/users/profile-image/presigned", "PATCH", { Key }); status("Profile image updated"); });
form("post-form", async ({ content, privacy, file }) => {
    if (!content.trim() && !file.size) throw new Error("A post needs text or an attachment");
    const attachments = file.size ? [await upload(file, "post")] : [];
    await api("/posts", "POST", { content, privacy, attachments }); $("post-form").reset(); await loadFeed(); status("Post created");
});
form("search", async ({ search }) => {
    const users = await api("/users/search?search=" + encodeURIComponent(search));
    const root = $("search-results"); root.replaceChildren();
    for (const user of users.filter(u => u._id !== state.userId)) {
        const el = item(root, user.firstName + " " + user.lastName, "@" + user.username);
        el.append(button("Add friend", async () => { await api("/friends/requests/" + user._id, "POST"); await loadRequests(); status("Friend request sent"); }));
    }
});
click("resend-code", async () => {
    const email = $("verify").elements.email;
    if (!email.reportValidity()) return;
    await api("/auth/resend-code", "POST", { email: email.value });
    status("If an unverified account exists, a new code was sent.");
});
click("reload-feed", loadFeed);
click("reload-friends", loadRequests);
click("reload-notifications", loadNotifications);
click("read-all", async () => { await api("/notifications/read-all", "PATCH"); await loadNotifications(); });
form("push", async ({ config, vapid }) => {
    state.firebase = await import("./firebase.js");
    await state.firebase.enablePush(JSON.parse(config), vapid, api, payload => {
        status(payload.notification?.body || "New notification");
        loadNotifications().catch(error => status(error.message));
    });
    status("FCM token registered successfully");
});
