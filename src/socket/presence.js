// Kullanıcı başına açık bağlantılar. Aynı kullanıcı birden fazla sekme/cihazla
// bağlanabildiği için tek socket.id tutmak yetmez.
const sockets = new Map(); // userId -> Set<socket.id>

export const isOnline = (userId) => sockets.has(userId);

// Kullanıcının ilk bağlantısıysa true döner
export function addSocket(userId, socketId) {
  const existing = sockets.get(userId);
  if (existing) {
    existing.add(socketId);
    return false;
  }
  sockets.set(userId, new Set([socketId]));
  return true;
}

// Kullanıcının son bağlantısı kapandıysa true döner
export function removeSocket(userId, socketId) {
  const existing = sockets.get(userId);
  if (!existing) return false;
  existing.delete(socketId);
  if (existing.size > 0) return false;
  sockets.delete(userId);
  return true;
}
