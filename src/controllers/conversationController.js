// chat-backend/src/controllers/conversationController.js
import db from "../../models/index.js";
import { Op } from "sequelize";
import { HttpError } from "../utils/httpError.js";
import { LIMITS, parseId } from "../utils/validate.js";

const { DirectConversation, Message, User } = db;

export const listMyConversations = async (req, res) => {
  const me = req.userId;
  const conversations = await DirectConversation.findAll({
    where: { [Op.or]: [{ userAId: me }, { userBId: me }] },
    include: [
      { model: User, as: "userA", attributes: ["id", "username"] },
      { model: User, as: "userB", attributes: ["id", "username"] },
      { model: Message, limit: 1, order: [["id", "DESC"]] } // Son mesajı al
    ],
    order: [["updatedAt", "DESC"]]
  });

  // Frontend'in beklediği formata dönüştür
  res.json(conversations.map((conv) => {
    const participant = conv.userA.id === me ? conv.userB : conv.userA;
    return {
      id: conv.id,
      participant: {
        id: participant.id,
        username: participant.username,
        // isOnline durumu socket'ten gelecek
        isOnline: false
      },
      lastMessage: conv.Messages[0] || null
    };
  }));
};

// ?limit=50&before=<mesaj id>  →  sayfalı okuma (eskiden yeniye sıralı döner).
// limit verilmezse eski istemciler için tüm geçmiş döner.
export const listMessages = async (req, res) => {
  const me = req.userId;
  const convId = parseId(req.params.id);
  const conv = await DirectConversation.findByPk(convId);
  if (!conv) throw new HttpError(404, "Conversation not found");
  if (![conv.userAId, conv.userBId].includes(me)) throw new HttpError(403, "Forbidden");

  const where = { conversationId: convId };
  if (req.query.before !== undefined) where.id = { [Op.lt]: parseId(req.query.before) };

  const limit = req.query.limit === undefined
    ? undefined
    : Math.min(parseId(req.query.limit), LIMITS.pageMax);

  const messages = await Message.findAll({ where, order: [["id", "DESC"]], limit });
  res.json(messages.reverse());
};
