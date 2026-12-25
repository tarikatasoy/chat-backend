// chat-backend/src/routes/conversations.js
import { Router } from "express";
import verifyToken from "../middleware/verifyToken.js";
import { listMyConversations, listMessages } from "../controllers/conversationController.js";

// Sohbetler arkadaşlık kabulünde açılır, mesajlar socket üzerinden gönderilir.
const router = Router();
router.use(verifyToken);

router.get("/", listMyConversations);
router.get("/:id/messages", listMessages);

export default router;
