# SocketChat — Real-Time Chat Application (MERN + Socket.IO)

A full-stack, real-time chat application: JWT-secured accounts, live messaging over
WebSockets, online/offline presence, typing indicators, and persistent chat history.

Built with the MERN stack (MongoDB, Express, React, Node.js) and Socket.IO.

## Features

| Feature | How it works |
|---|---|
| **JWT authentication** | Register/login over REST (`bcryptjs` hashing). The JWT is required both for REST calls (Bearer header) and the Socket.IO handshake — unauthenticated sockets are rejected at connect time. |
| **Real-time messaging** | `chat:message` events over Socket.IO (WebSocket transport). The server persists every message to MongoDB, then broadcasts to the room. Senders get an ack (used as the latency measurement point). |
| **Online/offline presence** | Server keeps a per-user set of active socket IDs, broadcasts `presence:state` on every connect/disconnect (multi-tab aware). |
| **Typing indicators** | Throttled `chat:typing` events, broadcast to everyone *except* the sender, with a 3 s auto-expiry. |
| **Persistent history** | Every message is stored with room + timestamp and a `{room, createdAt: -1}` index. REST `GET /api/messages` supports cursor pagination (`?before=<ISO>`); a snapshot is also pushed on socket connect. |

## Architecture

```
frontend (React + Vite)                backend (Node + Express 5)
┌───────────────────────────┐          ┌─────────────────────────────┐
│ AuthPage ── REST /api/auth│  HTTP    │ routes/auth.js  (JWT issue) │
│ ChatWindow ─ REST history │ ◄──────► │ routes/messages.js (cursor) │
│ socket.io-client (ws)     │          │ middleware/auth.js (Bearer) │
│  ├ chat:message (+ack)    │ WS       │ sockets/chat.js             │
│  ├ chat:typing            │ ◄──────► │  ├ handshake JWT auth       │
│  └ presence:state         │          │  ├ persist + broadcast      │
└───────────────────────────┘          │  └ presence map             │
                                       │ models/ (User, Message)     │
                                       └──────────────▲──────────────┘
                                                      │ mongoose
                                                 MongoDB
```

## Load benchmark

Measured with [`backend/benchmark/benchmark.mjs`](backend/benchmark/benchmark.mjs):
an in-memory MongoDB, the real backend as a child process, N concurrent
socket clients each sending 40 messages sequentially (waiting for the server
ack after each persist+broadcast). Latency = client-side round-trip.
Node 20, single node process, loopback network. Reproducible — run `npm run bench`.

| Concurrency | Messages | p50 | p95 | p99 | Throughput |
|---|---|---|---|---|---|
| 10  | 400  | 15–19 ms | 28–36 ms  | 37–42 ms  | 509–599 msg/s |
| 25  | 1000 | 33 ms    | 62–65 ms  | 78–93 ms  | 665–675 msg/s |
| 50  | 2000 | 66 ms    | 100–102 ms | 121–127 ms | ~728 msg/s |

Also measured: login p50 ≈ 84 ms / p95 ≈ 92 ms (includes a bcrypt verify);
`GET /api/messages?limit=50` p50 ≈ 4–6 ms / p95 ≈ 6–8 ms (indexed, 2 000-doc collection).

> Numbers are from a shared 2-vCPU sandbox; on real hardware expect lower.
> The point of publishing them is honest, reproducible measurement — the
> benchmark script is the spec.

## Getting started

Prereqs: Node 18+, and any MongoDB instance (local `mongod`, Atlas, or Docker).

```bash
# 1. backend
cd backend
cp .env.example .env          # set DB_URL + JWT_SECRET
npm install
npm run dev                   # api on http://localhost:4000

# 2. frontend (new terminal)
cd frontend
npm install
npm run dev                   # vite on http://localhost:5173 (proxies /api + /socket.io)
```

Open http://localhost:5173, register two users in two browser tabs, and chat.

Optional but recommended: `npm run bench` (backend only — spins up its own
in-memory MongoDB on port 4001, does not touch your dev database).

## API

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/register` | – | `{username, password}` → `{token, user}` |
| POST | `/api/auth/login` | – | `{username, password}` → `{token, user}` |
| GET  | `/api/auth/me` | Bearer | validate stored token on app boot |
| GET  | `/api/messages?room&limit&before` | Bearer | paginated history (default 50, max 100) |
| GET  | `/api/health` | – | liveness probe |

Socket events (all require a valid JWT in the handshake `auth.token`):
`chat:join`, `chat:message` (server-acked), `chat:typing`, `chat:history`,
`chat:message` (incoming), `presence:state`.

## Project structure

```
backend/
  src/
    index.js               # express + socket.io bootstrap
    config/db.js
    models/User.js         # bcrypt hooks
    models/Message.js      # room+createdAt index
    middleware/            # JWT sign/verify, requireAuth
    routes/auth.js         # register/login/me
    routes/messages.js     # cursor-paginated history
    sockets/chat.js        # handshake auth, messaging, presence, typing
  benchmark/benchmark.mjs  # load benchmark (see table above)
frontend/
  src/
    components/            # AuthPage, ChatWindow, MessageList, MessageInput, PresenceBar
    context/AuthContext.jsx
    lib/api.js, lib/socket.js
```

## Author

Amit Ravi Mishra — [GitHub](https://github.com/Amitr05)
