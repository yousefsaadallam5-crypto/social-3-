const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { Types } = require("mongoose");
const jwt = require("jsonwebtoken");
const { S3Client, HeadObjectCommand, PutObjectTaggingCommand } = require("@aws-sdk/client-s3");

// Never use real cloud credentials or a live database in these tests.
Object.assign(process.env, {
    MONGO_URL: "mongodb://127.0.0.1:27017/social_test",
    JWT_ACCESS_SECRET: "test-access-secret-only",
    JWT_REFRESH_SECRET: "test-refresh-secret-only",
    AWS_REGION: "eu-central-1", AWS_ACCESS_KEY_ID: "test-access-key", AWS_SECRET_ACCESS_KEY: "test-secret-key", AWS_BUCKET_NAME: "test-social-app",
    APPLICATION_NAME: "socialmedia", FIREBASE_ENABLED: "false", REQUIRE_LAMBDA_VALIDATION: "false"
});
const app = require("../dist/app").default;
const { User } = require("../dist/module/user/user.model");
const { Post, PostPrivacy } = require("../dist/module/post/post.model");
const { Notification, NotificationType } = require("../dist/module/notification/notification.model");
const { FriendRequest, FriendStatus } = require("../dist/module/friend/friend.model");
const { pairKey, sendFriendRequest, processFriendRequest } = require("../dist/module/friend/friend.service");
const { markRead } = require("../dist/module/notification/notification.service");
const { createPostSchema, updatePostSchema } = require("../dist/module/post/post.validation");
const { createPost, updatePost, canViewPost } = require("../dist/module/post/post.service");
const { presignUserUpload, confirmUploadedFile, s3Client } = require("../dist/common/utils/s3");
const { handler } = require("../lambda/index.cjs");

const a = new Types.ObjectId(), b = new Types.ObjectId(), c = new Types.ObjectId();
let server, root;
before(async () => {
    server = app.listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    root = "http://127.0.0.1:" + server.address().port;
});
after(() => new Promise(resolve => server.close(resolve)));
const token = jwt.sign({ userId: String(a), role: "user", type: "access" }, process.env.JWT_ACCESS_SECRET);
async function http(path, method = "GET", body, auth = true) {
    return fetch(root + path, { method, headers: { ...(auth ? { Authorization: "Bearer " + token } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
}
test("notification schema includes all required fields, defaults and collection", () => {
    const n = new Notification({ recipient_id: a, sender_id: b, target_id: c, type: NotificationType.FRIEND_REQUEST });
    assert.equal(n.validateSync(), undefined);
    assert.equal(Notification.collection.name, "notifications");
    assert.ok(n.notification_id instanceof Types.ObjectId);
    assert.equal(n.is_read, false);
    assert.ok(n.created_at instanceof Date);
    assert.ok(new Notification({ type: "invalid" }).validateSync());
});
test("post schema requires content or attachment and valid privacy", async () => {
    await assert.rejects(new Post({ authorId: a }).validate());
    await new Post({ authorId: a, content: "Hello" }).validate();
    assert.ok(createPostSchema.validate({ content: "  " }).error);
    assert.equal(createPostSchema.validate({ content: "hello" }).error, undefined);
    assert.ok(updatePostSchema.validate({ authorId: b.toString() }).error);
});
test("friend pair key is independent of direction", () => {
    assert.equal(pairKey(String(a), String(b)), pairKey(String(b), String(a)));
});
test("friend request creates recipient notification, accept notifies original sender", async t => {
    t.mock.method(User, "exists", async () => ({ _id: b }));
    t.mock.method(FriendRequest, "findOne", async () => null);
    const request = { _id: c, senderId: a, recipientId: b, status: FriendStatus.PENDING };
    t.mock.method(FriendRequest, "create", async input => {
        assert.equal(input.pairKey, pairKey(String(a), String(b)));
        return request;
    });
    const alerts = [];
    t.mock.method(Notification, "create", async input => { alerts.push(input); return { ...input, notification_id: new Types.ObjectId() }; });
    await sendFriendRequest(String(a), String(b));
    assert.equal(alerts[0].type, NotificationType.FRIEND_REQUEST);
    assert.equal(String(alerts[0].recipient_id), String(b));
    t.mock.method(FriendRequest, "findOneAndUpdate", async (filter, update) => {
        assert.equal(filter.recipientId, String(b)); assert.equal(filter.status, FriendStatus.PENDING);
        assert.equal(update.$set.status, FriendStatus.ACCEPTED);
        return { ...request, status: FriendStatus.ACCEPTED };
    });
    await processFriendRequest(String(b), String(c), "accept");
    assert.equal(alerts[1].type, NotificationType.FRIEND_ACCEPTED);
    assert.equal(String(alerts[1].recipient_id), String(a));
});
test("cannot send friend request to self or read another recipient's notification", async t => {
    await assert.rejects(sendFriendRequest(String(a), String(a)), { statusCode: 400 });
    t.mock.method(Notification, "findOneAndUpdate", async filter => {
        assert.equal(filter.recipient_id, String(a)); assert.equal(filter.notification_id, String(c));
        return null;
    });
    await assert.rejects(markRead(String(a), String(c)), { statusCode: 404 });
});
test("post creation sets authenticated author, update is owner scoped", async t => {
    t.mock.method(Post, "create", async input => {
        assert.equal(input.authorId, String(a));
        return { populate: async () => input };
    });
    assert.equal((await createPost(String(a), { content: "Hello" })).content, "Hello");
    t.mock.method(Post, "findOne", async filter => {
        assert.equal(filter.authorId, String(a)); return null;
    });
    await assert.rejects(updatePost(String(a), String(c), { content: "changed" }), { statusCode: 404 });
});
test("privacy denies private post access and allows friends-only for accepted friend", async t => {
    assert.equal(await canViewPost(String(a), { authorId: b, privacy: PostPrivacy.PRIVATE }), false);
    assert.equal(await canViewPost(String(a), { authorId: a, privacy: PostPrivacy.PRIVATE }), true);
    t.mock.method(User, "findOne", () => ({ select: () => ({ lean: async () => ({ privacy: "private", followers: [] }) }) }));
    t.mock.method(FriendRequest, "exists", async () => ({ _id: c }));
    assert.equal(await canViewPost(String(a), { authorId: b, privacy: PostPrivacy.FRIENDS }), true);
});
test("S3 presigned URL is owner-scoped and content type signed; reject other user key", async () => {
    const { Key, url } = await presignUserUpload(String(a), "pic.png", "image/png", "post");
    assert.ok(Key.startsWith("socialmedia/users/" + a + "/presigned/post/"));
    assert.ok(new URL(url).searchParams.get("X-Amz-SignedHeaders").includes("content-type"));
    await assert.rejects(confirmUploadedFile(String(b), Key), { statusCode: 403 });
});
test("S3 completion verifies type and size; Lambda tags valid upload", async t => {
    t.mock.method(s3Client, "send", async () => ({ ContentType: "image/png", ContentLength: 120 }));
    const Key = "socialmedia/users/" + a + "/presigned/post/test.png";
    assert.equal((await confirmUploadedFile(String(a), Key, "post")).size, 120);
    const commands = [];
    t.mock.method(S3Client.prototype, "send", async command => {
        commands.push(command);
        if (command instanceof HeadObjectCommand) return { ContentType: "image/png", ContentLength: 120 };
        return {};
    });
    const result = await handler({ Records: [{ eventName: "ObjectCreated:Put", s3: { bucket: { name: "test-social-app" }, object: { key: Key } } }] });
    assert.equal(result[0].status, "validated");
    assert.ok(commands[1] instanceof PutObjectTaggingCommand);
});
test("HTTP routes protect notification collection and validate request inputs", async t => {
    assert.equal((await http("/api/v1/notifications", "GET", undefined, false)).status, 401);
    assert.equal((await http("/api/v1/storage/presigned-get", "GET", undefined, false)).status, 401);
    t.mock.method(User, "findOne", () => ({ select: async () => ({ _id: a, role: "user" }) }));
    const emptyPost = await http("/api/v1/posts", "POST", { content: "" });
    assert.equal(emptyPost.status, 400);
    assert.equal((await emptyPost.json()).success, false);
    assert.equal((await http("/api/v1/friends/requests/not-an-id", "POST")).status, 400);
    assert.equal((await http("/api/v1/notifications?limit=500")).status, 400);
    assert.equal((await http("/api/v1/does-not-exist")).status, 404);
    assert.equal((await http("/demo/", "GET", undefined, false)).status, 200);
});

test("requests without a body are rejected with 400, not 500", async () => {
    for (const path of ["login", "signup", "confirm-email", "refresh", "resend-code"]) {
        assert.equal((await http("/api/v1/auth/" + path, "POST", undefined, false)).status, 400, path);
    }
});
test("local upload never keeps a client-chosen executable extension", async t => {
    t.mock.method(User, "findOne", () => ({ select: async () => ({ _id: a, role: "user" }) }));
    const data = new FormData();
    data.append("file", new Blob(["<script></script>"], { type: "image/png" }), "evil.html");
    const response = await fetch(root + "/api/v1/storage/local", { method: "POST", headers: { Authorization: "Bearer " + token }, body: data });
    assert.equal(response.status, 201);
    const { url } = (await response.json()).data;
    assert.ok(url.endsWith(".png"));
    await require("node:fs/promises").unlink("." + decodeURIComponent(url));
});
