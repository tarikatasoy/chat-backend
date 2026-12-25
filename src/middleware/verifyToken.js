import { readToken } from "../utils/token.js";

export default function verifyToken(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) return res.status(401).json({ error: "No token" });

  try {
    req.userId = readToken(token);
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
  next();
}
