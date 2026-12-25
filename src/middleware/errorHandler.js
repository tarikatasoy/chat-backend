import { UniqueConstraintError } from "sequelize";

export function notFound(req, res) {
  res.status(404).json({ error: "not found" });
}

// Express hata yakalayıcıyı 4 parametresinden tanır, `next` kullanılmasa da kalmalı
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof UniqueConstraintError) {
    return res.status(409).json({ error: "already exists" });
  }
  // HttpError ve body-parser hataları (bozuk JSON, çok büyük gövde) 4xx taşır
  const status = err.status ?? err.statusCode;
  if (status >= 400 && status < 500) return res.status(status).json({ error: err.message });

  // Beklenmeyen hataların ayrıntısı istemciye değil, loga gider
  console.error(err);
  res.status(500).json({ error: "internal server error" });
}
