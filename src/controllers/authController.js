// chat-backend/src/controllers/authController.js
import bcrypt from "bcrypt";
import { UniqueConstraintError } from "sequelize";
import db from "../../models/index.js";
import { HttpError } from "../utils/httpError.js";
import { signToken } from "../utils/token.js";
import { parseRegister } from "../utils/validate.js";

const { User } = db;

const publicUser = ({ id, username, email }) => ({ id, username, email });

// Kayıtlı olmayan email'de de bcrypt çalıştırılır ki yanıt süresi hesabın varlığını ele vermesin
const dummyHash = bcrypt.hash("no-such-user", 10);

export async function register(req, res) {
  const { email, username, password } = parseRegister(req.body);
  const hash = await bcrypt.hash(password, 10);

  let user;
  try {
    user = await User.create({ email, username, password: hash });
  } catch (e) {
    if (e instanceof UniqueConstraintError) throw new HttpError(409, "email or username already in use");
    throw e;
  }

  // Kayıt sonrası direkt login: token döndür
  res.status(201).json({ token: signToken(user.id), user: publicUser(user) });
}

export async function login(req, res) {
  const { email, password } = req.body ?? {};
  if (typeof email !== "string" || typeof password !== "string") {
    throw new HttpError(400, "email and password are required");
  }

  const user = await User.findOne({ where: { email: email.trim() } });
  const ok = await bcrypt.compare(password, user?.password ?? (await dummyHash));
  if (!user || !ok) throw new HttpError(401, "Invalid credentials");

  res.json({ token: signToken(user.id), user: publicUser(user) });
}

// Sayfa yenilendiğinde istemcinin oturumu geri yükleyebilmesi için
export async function me(req, res) {
  const user = await User.findByPk(req.userId);
  if (!user) throw new HttpError(401, "Invalid token");
  res.json({ user: publicUser(user) });
}
