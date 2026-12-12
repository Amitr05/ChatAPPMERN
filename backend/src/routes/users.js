import { Router } from "express";
import User from "../models/User.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

/** GET /api/users -> { users } (all registered users except current user) */
router.get("/", requireAuth, async (req, res) => {
  try {
    const docs = await User.find({ _id: { $ne: req.user._id } })
      .select("_id username")
      .sort({ username: 1 })
      .lean();

    res.json({
      users: docs.map((u) => ({ id: u._id.toString(), username: u.username })),
    });
  } catch {
    res.status(500).json({ error: "failed to load users" });
  }
});

export default router;
