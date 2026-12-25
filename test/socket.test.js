import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { io as connect } from "socket.io-client";
import { never, once, send, startTestServer } from "./helpers.js";

let api;
before(async () => { api = await startTestServer(); });
after(() => api.stop());

const twoUsers = async (x, y) => [await api.register(x), await api.register(y)];

test("invalid token cannot connect", async () => {
  const socket = connect(api.url, { auth: { token: "garbage" }, reconnection: false });
  const err = await once(socket, "connect_error");
  assert.match(err.message, /Invalid token/);
});

test("messages arrive right after a request is accepted, without reconnecting", async () => {
  const [a, b] = await twoUsers("ayse", "burak");
  const [sa, sb] = [await api.connect(a.token), await api.connect(b.token)];
  const online = once(sa, "user:online");
  const convId = await api.befriend(a, b);
  assert.deepEqual(await online, { id: b.id });

  const received = once(sb, "message:new");
  const ack = await send(sa, { convId, body: "  selam  " });
  assert.equal(ack.ok, true);
  assert.equal(ack.message.body, "selam");
  assert.deepEqual(await received, ack.message);
});

test("sender's other tabs get the message, the sending tab only gets the ack", async () => {
  const [a, b] = await twoUsers("cem", "derya");
  const convId = await api.befriend(a, b);
  const [tab1, tab2] = [await api.connect(a.token), await api.connect(a.token)];
  const other = once(tab2, "message:new");
  const quiet = never(tab1, "message:new");
  await send(tab1, { convId, body: "merhaba" });
  assert.equal((await other).body, "merhaba");
  await quiet;
});

test("closing one of two tabs keeps the user online", async () => {
  const [a, b] = await twoUsers("emre", "figen");
  await api.befriend(a, b);
  const watcher = await api.connect(b.token);
  const [tab1, tab2] = [await api.connect(a.token), await api.connect(a.token)];
  const quiet = never(watcher, "user:offline");
  tab1.close();
  await quiet;
  const offline = once(watcher, "user:offline");
  tab2.close();
  assert.deepEqual(await offline, { id: a.id });
});

test("strangers can neither write nor fake typing in a conversation", async () => {
  const [a, b] = await twoUsers("gul", "hakan");
  const convId = await api.befriend(a, b);
  const stranger = await api.connect((await api.register("yabanci")).token);
  const victim = await api.connect(a.token);
  const quiet = Promise.all([never(victim, "typing:start"), never(victim, "message:new")]);
  stranger.emit("typing:start", { convId });
  assert.equal((await send(stranger, { convId, body: "x" })).ok, false);
  await quiet;

  const typing = once(victim, "typing:start");
  (await api.connect(b.token)).emit("typing:start", { convId });
  assert.deepEqual(await typing, { conversationId: convId, userId: b.id });
});

test("malformed events are refused and the server stays up", async () => {
  const user = await api.register("bozuk");
  const socket = await api.connect(user.token);
  socket.emit("typing:start");
  socket.emit("typing:stop", null);
  socket.emit("message:send");
  socket.emit("message:send", { convId: "x" }, "not-a-function");
  for (const payload of [null, {}, { convId: 1 }, { convId: 1, body: "   " }, { convId: 1, body: "x".repeat(4001) }]) {
    assert.equal((await send(socket, payload)).ok, false);
  }
  assert.equal((await api.get("/api/health")).status, 200);
});

test("the latest conversation moves to the top of the list", async () => {
  const [a, b] = await twoUsers("irem", "kerem");
  const c = await api.register("leyla");
  const first = await api.befriend(a, b);
  await api.befriend(a, c);
  await send(await api.connect(a.token), { convId: first, body: "üste çık" });
  const { body } = await api.get("/api/conversations", a.token);
  assert.equal(body[0].id, first);
  assert.equal(body[0].lastMessage.body, "üste çık");
});
