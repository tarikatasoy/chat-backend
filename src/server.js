// chat-backend/src/server.js
import db from "../models/index.js";
import { createServer } from "./app.js";
import { assertEnv, env } from "./config/env.js";

assertEnv();

await db.sequelize.authenticate();
// Eksik tablo ve indeksleri oluşturur, var olan tabloları değiştirmez.
// alter:true her açılışta mükerrer UNIQUE kısıtı eklediği için yalnızca bilerek açılmalı.
await db.sequelize.sync({ alter: env.dbSyncAlter });

const { server, io } = createServer();
server.listen(env.port, () => console.log(`🚀 HTTP+WS ready on :${env.port}`));

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await io.close(); // HTTP sunucusunu da kapatır
  await db.sequelize.close();
  process.exit(0);
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
