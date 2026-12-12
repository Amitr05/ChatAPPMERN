import { Router } from "express";
import User from "../models/User.js";
import { signToken, requireAuth } from "../middleware/auth.js";

const router = Router();

/** POST /api/auth/register { username, password } -> { token, user } */
router.post("/register", async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password)
      return res.status(400).json({ error: "username and password are required" });
    if (password.length < 6)
      return res.status(400).json({ error: "password must be at least 6 characters" });

    const exists = await User.findOne({ username }).lean();
    if (exists) return res.status(409).json({ error: "username already taken" });

    const user = await User.create({
      username,
      passwordHash: await User.hashPassword(password),
    });
    req.app.get("io")?.emit("users:updated", user.toPublic());
    res.status(201).json({ token: signToken(user), user: user.toPublic() });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: "username already taken" });
    }
    res.status(500).json({ error: "registration failed" });
  }
});

/** POST /api/auth/login { username, password } -> { token, user } */
router.post("/login", async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password)
      return res.status(400).json({ error: "username and password are required" });

    const user = await User.findOne({ username });
    if (!user || !(await user.verifyPassword(password)))
      return res.status(401).json({ error: "invalid credentials" });

    res.json({ token: signToken(user), user: user.toPublic() });
  } catch {
    res.status(500).json({ error: "login failed" });
  }
});

/** GET /api/auth/me -> { user } (validates stored token on app boot) */
router.get("/me", requireAuth, (req, res) => {
  res.json({ user: req.user.toPublic() });
});

export default router;
