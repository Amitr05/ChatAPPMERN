import { Router } from "express";
import Message from "../models/Message.js";
import { requireAuth } from "../middleware/auth.js";
import { canAccessRoom, getDmRecipient } from "../lib/rooms.js";

const router = Router();

/**
 * GET /api/messages?room=general&limit=50&before=<ISO date>
 * Returns the most recent `limit` messages for a room, oldest-first,
 * optionally paginating with `before` (cursor = createdAt of oldest loaded).
 */
router.get("/", requireAuth, async (req, res) => {
  try {
    const room = String(req.query.room || "general");
    if (!canAccessRoom(room, req.user._id.toString())) {
      return res.status(403).json({ error: "forbidden room" });
    }

    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 100);
    const before = req.query.before ? new Date(req.query.before) : null;

    const query = { room };
    if (before && !isNaN(before)) query.createdAt = { $lt: before };

    // newest-first from DB, then reverse so the client can render top-down
    const docs = await Message.find(query).sort({ createdAt: -1 }).limit(limit).lean();
    const messages = docs.reverse().map((d) => ({
      id: d._id.toString(),
      room: d.room,
      username: d.username,
      text: d.text,
      edited: Boolean(d.edited),
      createdAt: d.createdAt.toISOString(),
    }));

    res.json({ room, count: messages.length, messages });
  } catch {
    res.status(500).json({ error: "failed to load history" });
  }
});

/** PATCH /api/messages/:id { text } -> { message } */
router.patch("/:id", requireAuth, async (req, res) => {
  try {
    const text = String(req.body?.text ?? "").trim().slice(0, 2000);
    if (!text) return res.status(400).json({ error: "message text is required" });

    const doc = await Message.findById(req.params.id);
    if (!doc) return res.status(404).json({ error: "message not found" });
    if (doc.sender.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: "you can only edit your own messages" });
    }

    doc.text = text;
    doc.edited = true;
    await doc.save();

    const message = doc.toPublic();
    const io = req.app.get("io");
    if (io) {
      const recipientId = getDmRecipient(doc.room, req.user._id.toString());
      if (recipientId) {
        io.to(doc.room).to(`user:${recipientId}`).emit("chat:message:updated", message);
      } else {
        io.to(doc.room).emit("chat:message:updated", message);
      }
    }

    res.json({ message });
  } catch {
    res.status(500).json({ error: "failed to update message" });
  }
});

/** DELETE /api/messages/:id -> { ok: true, id, room } */
router.delete("/:id", requireAuth, async (req, res) => {
  try {
    const doc = await Message.findById(req.params.id);
    if (!doc) return res.status(404).json({ error: "message not found" });
    if (doc.sender.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: "you can only delete your own messages" });
    }

    const payload = { id: doc._id.toString(), room: doc.room };
    await doc.deleteOne();

    const io = req.app.get("io");
    if (io) {
      const recipientId = getDmRecipient(doc.room, req.user._id.toString());
      if (recipientId) {
        io.to(doc.room).to(`user:${recipientId}`).emit("chat:message:deleted", payload);
      } else {
        io.to(doc.room).emit("chat:message:deleted", payload);
      }
    }

    res.json({ ok: true, ...payload });
  } catch {
    res.status(500).json({ error: "failed to delete message" });
  }
});

export default router;
