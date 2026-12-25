import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import jwt from "jsonwebtoken";
import { startTestServer } from "./helpers.js";

let api;
before(async () => { api = await startTestServer(); });
after(() => api.stop());

test("register returns a token and never the password hash", async () => {
  const res = await api.post("/api/auth/register", { email: "ali@example.com", username: "ali", password: "password123" });
  assert.equal(res.status, 201);
  assert.deepEqual(Object.keys(res.body.user).sort(), ["email", "id", "username"]);
  assert.ok(res.body.token);
});

test("register rejects duplicates and invalid input", async () => {
  const bad = [
    [{ email: "ali@example.com", username: "ali2", password: "password123" }, 409],
    [{ email: "x", username: "veli", password: "password123" }, 400],
    [{ email: "v@example.com", username: "veli", password: "short" }, 400]
  ];
  for (const [body, status] of bad) {
    assert.equal((await api.post("/api/auth/register", body)).status, status);
  }
  // Gövdesi olmayan istek 500 değil 400 dönmeli
  assert.equal((await api.request("POST", "/api/auth/register")).status, 400);
});

test("login works and /me restores the session", async () => {
  const login = await api.post("/api/auth/login", { email: "ali@example.com", password: "password123" });
  assert.equal(login.status, 200);
  const me = await api.get("/api/auth/me", login.body.token);
  assert.equal(me.body.user.username, "ali");
});

test("bad tokens are rejected", async () => {
  assert.equal((await api.get("/api/conversations")).status, 401);
  assert.equal((await api.get("/api/conversations", "garbage")).status, 401);
  const forged = jwt.sign({ userId: 1 }, "another-secret");
  assert.equal((await api.get("/api/conversations", forged)).status, 401);
});

test("malformed JSON and ids give 400, unknown paths 404", async () => {
  assert.equal((await api.request("POST", "/api/auth/login", { raw: "{oops" })).status, 400);
  const user = await api.register("idtest");
  assert.equal((await api.get("/api/conversations/abc/messages", user.token)).status, 400);
  assert.equal((await api.get("/api/conversations/99999999999/messages", user.token)).status, 400);
  assert.equal((await api.get("/api/nope")).status, 404);
});

test("friend request flow", async () => {
  const [a, b, c] = [await api.register("fatma"), await api.register("gizem"), await api.register("hasan")];
  const sent = await api.post("/api/friends/request", { toUsername: "gizem" }, a.token);
  assert.equal(sent.status, 201);
  assert.equal((await api.post("/api/friends/request", { toUsername: "fatma" }, b.token)).status, 409);

  const accept = `/api/friends/request/${sent.body.id}/accept`;
  assert.equal((await api.post(accept, undefined, a.token)).status, 403, "sender cannot accept");
  assert.equal((await api.post(accept, undefined, c.token)).status, 403, "stranger cannot accept");
  assert.equal((await api.get("/api/friends/requests/incoming", b.token)).body[0].requester.username, "fatma");
  assert.equal((await api.post(accept, undefined, b.token)).status, 200);

  assert.deepEqual((await api.get("/api/friends", a.token)).body, [{ id: b.id, username: "gizem" }]);
  assert.equal((await api.get("/api/conversations", b.token)).body.length, 1);

  assert.equal((await api.del(`/api/friends/${b.id}`, a.token)).status, 204);
  assert.deepEqual((await api.get("/api/friends", b.token)).body, []);
});

test("two simultaneous requests create a single friendship", async () => {
  const [a, b] = [await api.register("ipek"), await api.register("jale")];
  const results = await Promise.all([
    api.post("/api/friends/request", { toUsername: "jale" }, a.token),
    api.post("/api/friends/request", { toUsername: "ipek" }, b.token)
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
});

test("search filters by name and treats % literally", async () => {
  const user = await api.register("arayan");
  const names = async (q) => (await api.get(`/api/friends/search?username=${encodeURIComponent(q)}`, user.token)).body.map((u) => u.username);
  assert.deepEqual(await names("GIZ"), ["gizem"]);
  assert.deepEqual(await names("%"), []);
  assert.ok(!(await names("")).includes("arayan"));
});

test("message history is private and paginated", async () => {
  const [a, b, c] = [await api.register("kaan"), await api.register("lale"), await api.register("mert")];
  const convId = await api.befriend(a, b);
  await api.db.Message.bulkCreate([1, 2, 3, 4, 5].map((n) => ({ body: `m${n}`, conversationId: convId, userId: a.id })));
  const path = `/api/conversations/${convId}/messages`;

  assert.equal((await api.get(path, c.token)).status, 403);
  assert.deepEqual((await api.get(path, b.token)).body.map((m) => m.body), ["m1", "m2", "m3", "m4", "m5"]);
  const page = (await api.get(`${path}?limit=2`, b.token)).body;
  assert.deepEqual(page.map((m) => m.body), ["m4", "m5"]);
  const older = (await api.get(`${path}?limit=2&before=${page[0].id}`, b.token)).body;
  assert.deepEqual(older.map((m) => m.body), ["m2", "m3"]);
});

// Sınırlayıcı IP başına sayar; diğer testleri etkilememesi için en sonda
test("repeated failed logins are rate limited", async () => {
  const statuses = [];
  for (let i = 0; i < 8; i++) {
    statuses.push((await api.post("/api/auth/login", { email: "ali@example.com", password: "wrong" })).status);
  }
  assert.equal(statuses.at(-1), 429);
});
