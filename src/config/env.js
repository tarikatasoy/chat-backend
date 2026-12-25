import dotenv from "dotenv";

dotenv.config({ quiet: true });

const bool = (value, fallback = false) =>
  value === undefined || value === "" ? fallback : ["1", "true", "yes"].includes(value.toLowerCase());

const list = (value) =>
  (value || "").split(",").map((item) => item.trim()).filter(Boolean);

// TRUST_PROXY: kaç adet reverse proxy arkasında çalışıldığı (0 = doğrudan internete açık)
const trustProxy = Number(process.env.TRUST_PROXY ?? 1);

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 4000,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  corsOrigins: list(process.env.CORS_ORIGIN),
  trustProxy: Number.isInteger(trustProxy) && trustProxy >= 0 ? trustProxy : 1,
  authRateLimit: Number(process.env.AUTH_RATE_LIMIT) || 20,
  dbSyncAlter: bool(process.env.DB_SYNC_ALTER)
};

// Eksik ayarla açılıp ilk istekte patlamak yerine baştan net bir hata ver.
export function assertEnv() {
  const missing = [];
  if (!process.env.JWT_SECRET) missing.push("JWT_SECRET");
  if (!process.env.DATABASE_URL) {
    for (const key of ["DB_HOST", "DB_NAME", "DB_USER"]) {
      if (!process.env[key]) missing.push(key);
    }
  }
  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(", ")} (see .env.example)`);
  }
}
