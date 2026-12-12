import { Server } from "socket.io";
import { verifyToken } from "../middleware/authJwt.js";
import Message from "../models/Message.js";
import { canAccessRoom, getDmRecipient } from "../lib/rooms.js";

const DEFAULT_ROOM = "general";

/**
 * Online presence state lives here: userId -> { username, sockets:Set }
 * In a multi-node deployment this moves to Redis pub/sub.
 */
const online = new Map();

function presenceSnapshot() {
  return [...online.values()].map((u) => ({ username: u.username }));
}

function broadcastPresence(io) {
  io.emit("presence:state", { users: presenceSnapshot() });
}

async function emitRoomHistory(socket, room) {
  const docs = await Message.find({ room }).sort({ createdAt: -1 }).limit(50).lean();
  socket.emit("chat:history", {
    room,
    messages: docs.reverse().map((d) => ({
      id: d._id.toString(),
      room: d.room,
      username: d.username,
      text: d.text,
      edited: Boolean(d.edited),
      createdAt: d.createdAt.toISOString(),
    })),
  });
}

export function attachSockets(httpServer, corsOrigin) {
  const io = new Server(httpServer, {
    cors: { origin: corsOrigin, methods: ["GET", "POST"] },
  });

  // --- handshake authentication: reject sockets without a valid JWT ---
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error("unauthorized: missing token"));
    try {
      socket.data.user = verifyToken(token); // { sub, username }
      next();
    } catch {
      next(new Error("unauthorized: invalid token"));
    }
  });

  io.on("connection", async (socket) => {
    const { sub: userId, username } = socket.data.user;
    socket.join(DEFAULT_ROOM);
    socket.join(`user:${userId}`);

    // presence bookkeeping (a user may hold multiple tabs/sockets)
    if (!online.has(userId)) online.set(userId, { username, sockets: new Set() });
    online.get(userId).sockets.add(socket.id);
    broadcastPresence(io);

    // send recent default room history so the chat is usable immediately
    await emitRoomHistory(socket, DEFAULT_ROOM);

    // join a channel or authorized DM room
    socket.on("chat:join", async ({ room = DEFAULT_ROOM } = {}) => {
      const target = String(room || DEFAULT_ROOM);
      if (!canAccessRoom(target, userId)) return;
      socket.join(target);
      await emitRoomHistory(socket, target);
    });

    // live message: validate -> persist -> broadcast to the room (and DM recipient)
    socket.on("chat:message", async (payload, ack) => {
      try {
        const room = String(payload?.room || DEFAULT_ROOM);
        if (!canAccessRoom(room, userId)) {
          if (typeof ack === "function") ack({ ok: false, error: "forbidden room" });
          return;
        }

        const text = String(payload?.text ?? "").trim().slice(0, 2000);
        if (!text) return;

        const doc = await Message.create({ room, sender: userId, username, text });
        const message = doc.toPublic();

        const recipientId = getDmRecipient(room, userId);
        if (recipientId) {
          io.to(room).to(`user:${recipientId}`).emit("chat:message", message);
        } else {
          io.to(room).emit("chat:message", message);
        }

        // let the sender stop showing "typing" immediately
        socket.to(room).emit("chat:typing", { room, username, isTyping: false });
        if (typeof ack === "function") ack({ ok: true, id: message.id, createdAt: message.createdAt });
      } catch {
        if (typeof ack === "function") ack({ ok: false });
      }
    });

    // typing indicator: only tell *other* people in the room
    socket.on("chat:typing", ({ room = DEFAULT_ROOM, isTyping } = {}) => {
      const target = String(room || DEFAULT_ROOM);
      if (!canAccessRoom(target, userId)) return;
      socket.to(target).emit("chat:typing", { room: target, username, isTyping: Boolean(isTyping) });
    });

    socket.on("disconnect", () => {
      const entry = online.get(userId);
      if (!entry) return;
      entry.sockets.delete(socket.id);
      if (entry.sockets.size === 0) online.delete(userId);
      broadcastPresence(io);
    });
  });

  return io;
}
