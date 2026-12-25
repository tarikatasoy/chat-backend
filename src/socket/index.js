import { Server } from "socket.io";
import { Op } from "sequelize";
import { readToken } from "../utils/token.js";
import { HttpError } from "../utils/httpError.js";
import { parseId, parseMessageBody } from "../utils/validate.js";
import { addSocket, isOnline, removeSocket } from "./presence.js";

const userRoom = (id) => `user:${id}`;
const convRoom = (id) => `conv:${id}`;

export default function initIO(server, db, { corsOrigin = true } = {}) {
  const io = new Server(server, { cors: { origin: corsOrigin } });

  io.use((socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      socket.handshake.headers?.authorization?.split(" ")[1];
    if (!token) return next(new Error("Authentication error: No token provided"));

    try {
      socket.userId = readToken(token);
      next();
    } catch {
      next(new Error("Authentication error: Invalid token"));
    }
  });

  const friendIdsOf = async (me) => {
    const friendships = await db.Friendship.findAll({
      where: { status: "ACCEPTED", [Op.or]: [{ userAId: me }, { userBId: me }] },
      attributes: ["userAId", "userBId"]
    });
    return friendships.map((f) => (f.userAId === me ? f.userBId : f.userAId));
  };

  const notifyFriends = (friendIds, event, me) => {
    if (friendIds.length > 0) io.to(friendIds.map(userRoom)).emit(event, { id: me });
  };

  const joinRooms = async (socket) => {
    const me = socket.userId;
    const convs = await db.DirectConversation.findAll({
      where: { [Op.or]: [{ userAId: me }, { userBId: me }] },
      attributes: ["id"]
    });
    socket.join(convs.map(({ id }) => convRoom(id)));
  };

  // Dinleyiciler `await`lerden ÖNCE bağlanır, yoksa bağlantı anında gönderilen olaylar kaybolur.
  io.on("connection", (socket) => {
    const me = socket.userId;
    const firstConnection = addSocket(me, socket.id);
    socket.join(userRoom(me));

    socket.on("message:send", async (payload, ack) => {
      const reply = typeof ack === "function" ? ack : () => {};
      try {
        const convId = parseId(payload?.convId);
        const body = parseMessageBody(payload?.body);

        const conv = await db.DirectConversation.findByPk(convId);
        if (!conv || ![conv.userAId, conv.userBId].includes(me)) {
          throw new HttpError(403, "Forbidden or conversation not found");
        }

        const msg = await db.Message.create({ body, conversationId: convId, userId: me });

        // Sohbet listesi updatedAt'e göre sıralanıyor; başka alan değişmediği için elle işaretle
        conv.changed("updatedAt", true);
        await conv.save();

        const message = msg.toJSON();
        // Gönderen sekme mesajı ack ile alır; odadaki herkes (gönderenin diğer sekmeleri dahil) olay ile
        socket.to(convRoom(convId)).emit("message:new", message);
        reply({ ok: true, message });
      } catch (e) {
        if (!(e instanceof HttpError)) console.error("[MESSAGE SEND ERROR]", e);
        reply({ ok: false, error: e instanceof HttpError ? e.message : "message could not be sent" });
      }
    });

    // Yalnızca üyesi olunan sohbete "yazıyor" bilgisi gönderilebilir
    for (const event of ["typing:start", "typing:stop"]) {
      socket.on(event, (payload) => {
        const room = convRoom(payload?.convId);
        if (socket.rooms.has(room)) {
          socket.to(room).emit(event, { conversationId: payload.convId, userId: me });
        }
      });
    }

    socket.on("disconnect", async () => {
      if (!removeSocket(me, socket.id)) return;
      try {
        notifyFriends(await friendIdsOf(me), "user:offline", me);
      } catch (e) {
        console.error("[DISCONNECT ERROR]", e);
      }
    });

    (async () => {
      const [friendIds] = await Promise.all([friendIdsOf(me), joinRooms(socket)]);
      if (firstConnection) notifyFriends(friendIds, "user:online", me);
      socket.emit("friends:online", friendIds.filter(isOnline));
    })().catch((e) => {
      console.error("[CONNECTION ERROR]", e);
      socket.disconnect(true); // istemci yeniden bağlanıp tekrar dener
    });
  });

  return io;
}

// Yeni arkadaşlık: iki tarafın açık bağlantılarını sohbet odasına al, çevrimiçi bilgisini paylaş
export function announceFriendship(io, a, b, convId) {
  io.in([userRoom(a), userRoom(b)]).socketsJoin(convRoom(convId));
  if (isOnline(a)) io.to(userRoom(b)).emit("user:online", { id: a });
  if (isOnline(b)) io.to(userRoom(a)).emit("user:online", { id: b });
}

// Arkadaşlık bitti: taraflar artık birbirinin çevrimiçi bilgisini görmez
export function announceUnfriend(io, a, b) {
  io.to(userRoom(a)).emit("user:offline", { id: b });
  io.to(userRoom(b)).emit("user:offline", { id: a });
}
