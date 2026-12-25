// models/index.js  –  tamamen ESM uyumlu
import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { Sequelize } from "sequelize";

// --------------------------------------------------
// __dirname / __filename emülasyonu
// --------------------------------------------------
const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

// --------------------------------------------------
// Bağlantı ayarları .env üzerinden gelir
// --------------------------------------------------
import config from "../config/config.js";

const db = {};
const sequelize = config.url
  ? new Sequelize(config.url, { dialect: "postgres", logging: config.options.logging })
  : new Sequelize(config.database, config.username, config.password, config.options);

// --------------------------------------------------
// Modelleri dinamik yükle (ESM import)
// --------------------------------------------------
const modelFiles = fs.readdirSync(__dirname).filter(
  (file) =>
    file.endsWith(".js") &&
    file !== path.basename(__filename) &&
    !file.endsWith(".test.js")
);

for (const file of modelFiles) {
  // Windows’ta “C:\…” yolu →  file:// URL’ine çevrilir
  const fileUrl = pathToFileURL(path.join(__dirname, file)).href;
  const { default: defineModel } = await import(fileUrl);
  const model = defineModel(sequelize, Sequelize.DataTypes);
  db[model.name] = model;
}

// İlişkileri çalıştır
for (const modelName of Object.keys(db)) {
  if (db[modelName].associate) db[modelName].associate(db);
}

db.sequelize = sequelize;
db.Sequelize = Sequelize;

export default db;
export { sequelize, Sequelize };
