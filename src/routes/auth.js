import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { register, login, me } from "../controllers/authController.js";
import verifyToken from "../middleware/verifyToken.js";
import { env } from "../config/env.js";

export default function authRoutes() {
  const router = Router();

  // Parola denemelerini sınırla: IP başına 15 dakikada en fazla N başarısız istek
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: env.authRateLimit,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "too many attempts" }
  });

  router.post("/register", limiter, register);
  router.post("/login", limiter, login);
  router.get("/me", verifyToken, me);

  return router;
}
