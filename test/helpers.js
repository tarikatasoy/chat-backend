import { io as connect } from "socket.io-client";

// Testler gerçek bir PostgreSQL'e karşı çalışır ve veritabanını SIFIRLAR.
// Yanlışlıkla geliştirme verisini silmemek için ad "test" içermek zorunda.
export async function startTestServer() {
  process.env.JWT_SECRET ||= "test-secret";
  process.env.AUTH_RATE_LIMIT ||= "5";
  const { default: db } = await import("../models/index.js");
  const name = db.sequelize.getDatabaseName();
  if (!/test/i.test(name)) throw new Error(`Refusing to reset database "${name}": its name must contain "test"`);

  const { createServer } = await import("../src/app.js");
  await db.sequelize.sync({ force: true });
  const { server, io } = createServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const sockets = [];

  const request = async (method, path, { token, body, raw } = {}) => {
    const res = await fetch(url + path, {
      method,
      headers: {
        ...(body !== undefined || raw ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body))
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  return {
    db,
    url,
    get: (path, token) => request("GET", path, { token }),
    post: (path, body, token) => request("POST", path, { body, token }),
    del: (path, token) => request("DELETE", path, { token }),
    request,

    async register(username) {
      const res = await request("POST", "/api/auth/register", {
        body: { username, email: `${username}@example.com`, password: "password123" }
      });
      return { ...res.body.user, token: res.body.token };
    },

    // Bağlanır ve ilk durum (friends:online) gelene kadar bekler
    async connect(token) {
      const socket = connect(url, { auth: { token }, reconnection: false, forceNew: true });
      sockets.push(socket);
      socket.initialOnline = await once(socket, "friends:online");
      return socket;
    },

    async befriend(a, b) {
      const { body: fr } = await request("POST", "/api/friends/request", { token: a.token, body: { toUsername: b.username } });
      await request("POST", `/api/friends/request/${fr.id}/accept`, { token: b.token });
      const { body } = await request("GET", "/api/conversations", { token: a.token });
      return body.find((c) => c.participant.id === b.id).id;
    },

    async stop() {
      sockets.forEach((s) => s.close());
      await io.close();
      await db.sequelize.close();
    }
  };
}

export const once = (socket, event, ms = 2000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), ms);
    socket.once(event, (value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });

// `event` bu süre içinde gelmemeli
export const never = (socket, event, ms = 250) =>
  new Promise((resolve, reject) => {
    const fail = (value) => reject(new Error(`unexpected ${event}: ${JSON.stringify(value)}`));
    socket.once(event, fail);
    setTimeout(() => {
      socket.off(event, fail);
      resolve();
    }, ms);
  });

export const send = (socket, payload) =>
  new Promise((resolve) => socket.emit("message:send", payload, resolve));
