const ROOM_ID_RE = /^[a-zA-Z0-9_-]{1,50}$/;

/**
 * Validate whether a user is allowed to access a room.
 * - "dm:<userIdA>_<userIdB>": only the two participants.
 * - Any other valid room ID (e.g. "general", "team-1"): any authenticated user with the ID.
 */
export function canAccessRoom(room, userId) {
  if (typeof room !== "string") return false;
  if (room.startsWith("dm:")) {
    const parts = room.slice(3).split("_");
    return parts.length === 2 && parts.includes(String(userId));
  }
  return ROOM_ID_RE.test(room);
}

export function getDmRecipient(room, senderId) {
  if (typeof room !== "string" || !room.startsWith("dm:")) return null;
  const parts = room.slice(3).split("_");
  if (parts.length !== 2) return null;
  return parts[0] === String(senderId) ? parts[1] : parts[0];
}
