import { Server } from "socket.io";
import { verifyToken } from "../middleware/authJwt.js";
import Message from "../models/Message.js";

const ROOM = "general";

/**
 *Online presence state lives here: userId -> { username, sockets:Set }
 * In a multi-node deployment this moves to Redis pub/sub.
 */
const online = new Map();

function presenceSnapshot() {
  return [...online.values()].map((u) => ({ username: u.username }));
}

function broadcastPresence(io) {
  io.to(ROOM).emit("presence:state", { users: presenceSnapshot() });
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
    socket.join(ROOM);

    // presence bookkeeping (a user may hold multiple tabs/sockets)
    if (!online.has(userId)) online.set(userId, { username, sockets: new Set() });
    online.get(userId).sockets.add(socket.id);
    broadcastPresence(io);

    // send recent history so the chat is usable after a refresh
    const docs = await Message.find({ room: ROOM }).sort({ createdAt: -1 }).limit(50).lean();
    socket.emit("chat:history", {
      room: ROOM,
      messages: docs.reverse().map((d) => ({
        id: d._id.toString(),
        room: d.room,
        username: d.username,
        text: d.text,
        createdAt: d.createdAt.toISOString(),
      })),
    });

    // live message: validate -> persist -> broadcast to the room
    socket.on("chat:message", async (payload, ack) => {
      try {
        const text = String(payload?.text ?? "").trim().slice(0, 2000);
        if (!text) return;

        const doc = await Message.create({ room: ROOM, sender: userId, username, text });
        const message = doc.toPublic();

        io.to(ROOM).emit("chat:message", message);
        // let the sender stop showing "typing" immediately
        socket.to(ROOM).emit("chat:typing", { username, isTyping: false });
        if (typeof ack === "function") ack({ ok: true, id: message.id, createdAt: message.createdAt });
      } catch {
        if (typeof ack === "function") ack({ ok: false });
      }
    });

    // typing indicator: only tell *other* people in the room
    socket.on("chat:typing", ({ isTyping } = {}) => {
      socket.to(ROOM).emit("chat:typing", { username, isTyping: Boolean(isTyping) });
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
