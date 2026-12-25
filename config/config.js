import "../src/config/env.js"; // .env dosyasını yükler

// Tüm ortamlar (development, test, production) aynı ortam değişkenlerini kullanır.
export default {
  url:      process.env.DATABASE_URL,
  username: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  options: {
    host:    process.env.DB_HOST,
    port:    Number(process.env.DB_PORT) || 5432,
    dialect: "postgres",
    logging: process.env.DB_LOG === "true" ? console.log : false
  }
};
