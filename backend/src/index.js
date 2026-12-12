import express from "express";
import http from "http";
import cors from "cors";
import "dotenv/config";

import connectDB from "./config/db.js";
import authRoutes from "./routes/auth.js";
import messageRoutes from "./routes/messages.js";
import userRoutes from "./routes/users.js";
import { attachSockets } from "./sockets/chat.js";

const PORT = process.env.PORT || 4000;
const CORS_ORIGIN = process.env.CLIENT_ORIGIN || "*";

const app = express();
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json());

app.get("/api/health", (_req, res) => res.json({ ok: true, uptime: process.uptime() }));
app.use("/api/auth", authRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/users", userRoutes);

const httpServer = http.createServer(app);
const io = attachSockets(httpServer, CORS_ORIGIN);
app.set("io", io);

async function start() {
  await connectDB(process.env.DB_URL);
  httpServer.listen(PORT, () =>
    console.log(`[api] ready on http://localhost:${PORT} (socket.io attached)`)
  );
}

start().catch((err) => {
  console.error("[fatal]", err.message);
  process.exit(1);
});

// graceful shutdown
for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    io.close();
    httpServer.close(() => process.exit(0));
  });
}
