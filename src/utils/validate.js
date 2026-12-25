import { HttpError } from "./httpError.js";

export const LIMITS = {
  usernameMin: 2,
  usernameMax: 32,
  emailMax: 254,
  passwordMin: 8,
  passwordMaxBytes: 72, // bcrypt 72 bayttan sonrasını yok sayar
  messageMax: 4000,
  pageMax: 100
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INT_MAX = 2147483647;

export function parseId(value) {
  const id = typeof value === "string" ? Number(value) : value;
  if (!Number.isInteger(id) || id < 1 || id > INT_MAX) throw new HttpError(400, "invalid id");
  return id;
}

export function parseRegister(body) {
  const { email, username, password } = body ?? {};
  if ([email, username, password].some((v) => typeof v !== "string")) {
    throw new HttpError(400, "email, username and password are required");
  }
  const cleanEmail = email.trim();
  const cleanUsername = username.trim();
  if (cleanEmail.length > LIMITS.emailMax || !EMAIL.test(cleanEmail)) {
    throw new HttpError(400, "invalid email");
  }
  if (cleanUsername.length < LIMITS.usernameMin || cleanUsername.length > LIMITS.usernameMax) {
    throw new HttpError(400, `username must be ${LIMITS.usernameMin}-${LIMITS.usernameMax} characters`);
  }
  if (password.length < LIMITS.passwordMin) {
    throw new HttpError(400, `password must be at least ${LIMITS.passwordMin} characters`);
  }
  if (Buffer.byteLength(password) > LIMITS.passwordMaxBytes) {
    throw new HttpError(400, "password is too long");
  }
  return { email: cleanEmail, username: cleanUsername, password };
}

export function parseMessageBody(body) {
  if (typeof body !== "string" || !body.trim()) throw new HttpError(400, "message is empty");
  if (body.length > LIMITS.messageMax) throw new HttpError(400, "message is too long");
  return body.trim();
}
