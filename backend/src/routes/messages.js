import { Router } from "express";
import Message from "../models/Message.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

/**
 * GET /api/messages?room=general&limit=50&before=<ISO date>
 * Returns the most recent `limit` messages for a room, oldest-first,
 * optionally paginating with `before` (cursor = createdAt of oldest loaded).
 */
router.get("/", requireAuth, async (req, res) => {
  try {
    const room = String(req.query.room || "general");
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
      createdAt: d.createdAt.toISOString(),
    }));

    res.json({ room, count: messages.length, messages });
  } catch {
    res.status(500).json({ error: "failed to load history" });
  }
});

export default router;
