import cors from "cors";
import express from "express";
import helmet from "helmet";
import http from "http";
import db from "../models/index.js";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import authRoutes from "./routes/auth.js";
import conversationRoutes from "./routes/conversations.js";
import friendRoutes from "./routes/friends.js";
import initIO from "./socket/index.js";

// HTTP + WebSocket sunucusunu kurar ama dinlemeye başlamaz (testler de bunu kullanır)
export function createServer() {
  const app = express();
  const server = http.createServer(app);

  // CORS_ORIGIN boşsa gelen Origin kabul edilir (oturum cookie ile değil Bearer token ile taşınıyor)
  const corsOrigin = env.corsOrigins.length > 0 ? env.corsOrigins : true;
  const io = initIO(server, db, { corsOrigin });

  app.set("trust proxy", env.trustProxy);
  app.use(helmet());
  app.use(cors({
    origin: corsOrigin,
    credentials: false,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  }));
  app.use(express.json({ limit: "100kb" }));

  // io'yu request'e ekle
  app.use((req, res, next) => {
    req.io = io;
    next();
  });

  app.get("/api/health", (req, res) => res.json({ ok: true }));
  app.use("/api/auth", authRoutes());
  app.use("/api/friends", friendRoutes);
  app.use("/api/conversations", conversationRoutes);

  app.use(notFound);
  app.use(errorHandler);

  return { app, server, io };
}
