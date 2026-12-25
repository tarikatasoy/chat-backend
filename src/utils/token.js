import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export const signToken = (userId) =>
  jwt.sign({ userId }, env.jwtSecret, { algorithm: "HS256", expiresIn: env.jwtExpiresIn });

// Geçersiz ya da süresi dolmuş token'da hata fırlatır
export const readToken = (token) =>
  jwt.verify(token, env.jwtSecret, { algorithms: ["HS256"] }).userId;
