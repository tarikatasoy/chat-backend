// chat-backend/src/controllers/friendController.js
import db from "../../models/index.js";
import { Op, UniqueConstraintError } from "sequelize";
import { HttpError } from "../utils/httpError.js";
import { LIMITS, parseId } from "../utils/validate.js";
import { announceFriendship, announceUnfriend } from "../socket/index.js";

const { User, Friendship, DirectConversation, sequelize } = db;

const userFields = ["id", "username"];
const pair = (x, y) => (x < y ? { userAId: x, userBId: y } : { userAId: y, userBId: x });
const involving = (me) => ({ [Op.or]: [{ userAId: me }, { userBId: me }] });
const escapeLike = (text) => text.replace(/[\\%_]/g, "\\$&");

export const searchUsers = async (req, res) => {
  const { username } = req.query;

  // Temel kural: Kendini hariç tut
  const where = { id: { [Op.ne]: req.userId } };

  // Eğer arama terimi varsa filtrele, yoksa listenin başını getir
  if (typeof username === "string" && username.trim()) {
    where.username = { [Op.iLike]: `%${escapeLike(username.trim())}%` };
  }

  res.json(await User.findAll({
    where,
    attributes: userFields,
    order: [["username", "ASC"]],
    limit: LIMITS.pageMax // ÖNEMLİ: Tüm veritabanını çekip sistemi kilitlememek için
  }));
};

export const sendRequest = async (req, res) => {
  const me = req.userId;
  const { toUsername } = req.body ?? {};
  if (typeof toUsername !== "string") throw new HttpError(400, "toUsername is required");

  const target = await User.findOne({ where: { username: toUsername.trim() } });
  if (!target || target.id === me) throw new HttpError(400, "invalid target");

  const key = pair(me, target.id);
  const existing = await Friendship.findOne({ where: key });
  if (existing?.status === "PENDING") throw new HttpError(409, "already pending");
  if (existing?.status === "ACCEPTED") throw new HttpError(409, "already friends");
  if (existing) throw new HttpError(403, "forbidden");

  let fr;
  try {
    fr = await Friendship.create({ ...key, status: "PENDING", requestedById: me });
  } catch (e) {
    // İki taraf aynı anda istek gönderdiyse
    if (e instanceof UniqueConstraintError) throw new HttpError(409, "already pending");
    throw e;
  }

  // İsteği alan kullanıcıya bildirim gönder
  const from = await User.findByPk(me, { attributes: userFields });
  req.io.to(`user:${target.id}`).emit("friend_request:new", { id: fr.id, from });

  res.status(201).json(fr);
};

export const incomingRequests = async (req, res) => {
  const me = req.userId;
  res.json(await Friendship.findAll({
    where: { status: "PENDING", ...involving(me), requestedById: { [Op.ne]: me } },
    include: [
      { model: User, as: "userA", attributes: userFields },
      { model: User, as: "userB", attributes: userFields },
      { model: User, as: "requester", attributes: userFields }
    ],
    order: [["id", "DESC"]]
  }));
};

export const outgoingRequests = async (req, res) => {
  res.json(await Friendship.findAll({
    where: { status: "PENDING", requestedById: req.userId },
    include: [
      { model: User, as: "userA", attributes: userFields },
      { model: User, as: "userB", attributes: userFields }
    ],
    order: [["id", "DESC"]]
  }));
};

// Yalnızca isteği ALAN taraf kabul/ret verebilir
async function findRequestForMe(req) {
  const me = req.userId;
  const fr = await Friendship.findByPk(parseId(req.params.id));
  if (!fr || fr.status !== "PENDING") throw new HttpError(404, "not found");
  if (![fr.userAId, fr.userBId].includes(me) || fr.requestedById === me) {
    throw new HttpError(403, "forbidden");
  }
  return fr;
}

export const acceptRequest = async (req, res) => {
  const fr = await findRequestForMe(req);
  const key = { userAId: fr.userAId, userBId: fr.userBId };

  // Arkadaşlık ve sohbet birlikte oluşsun; biri başarısızsa ikisi de geri alınsın
  const conv = await sequelize.transaction(async (transaction) => {
    await fr.update({ status: "ACCEPTED", acceptedAt: new Date() }, { transaction });
    const [row] = await DirectConversation.findOrCreate({ where: key, defaults: key, transaction });
    return row;
  });

  // Açık bağlantıları yeni sohbet odasına al, yoksa mesajlar yeniden bağlanana kadar ulaşmaz
  announceFriendship(req.io, fr.userAId, fr.userBId, conv.id);

  // İsteği gönderen kullanıcıya kabul edildiğini bildir
  const acceptedBy = await User.findByPk(req.userId, { attributes: userFields });
  req.io.to(`user:${fr.requestedById}`).emit("friend_request:accepted", { id: fr.id, acceptedBy });

  res.json(fr);
};

export const declineRequest = async (req, res) => {
  const fr = await findRequestForMe(req);
  await fr.destroy();
  res.status(204).end();
};

export const myFriends = async (req, res) => {
  const me = req.userId;
  const list = await Friendship.findAll({
    where: { status: "ACCEPTED", ...involving(me) },
    include: [
      { model: User, as: "userA", attributes: userFields },
      { model: User, as: "userB", attributes: userFields }
    ]
  });

  res.json(list.map((f) => {
    const friend = f.userAId === me ? f.userB : f.userA;
    return { id: friend.id, username: friend.username };
  }));
};

export const unfriend = async (req, res) => {
  const me = req.userId;
  const otherId = parseId(req.params.friendUserId);

  const fr = await Friendship.findOne({ where: { ...pair(me, otherId), status: "ACCEPTED" } });
  if (!fr) throw new HttpError(404, "not friends");

  await fr.destroy();
  announceUnfriend(req.io, me, otherId);
  res.status(204).end();
};
