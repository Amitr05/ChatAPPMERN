/**
 * Load benchmark for the chat backend.
 *
 * Methodology (reproducible):
 *  1. Boots an in-memory MongoDB (mongodb-memory-server) — no network variance.
 *  2. Starts the real backend as a child process (Express + Socket.IO over TCP).
 *  3. Registers users over REST, measures login latency.
 *  4. For each concurrency level (10 / 25 / 50 clients), every client sends
 *     40 messages sequentially and waits for the server ACK each time.
 *     Latency = client-side round-trip (send -> server ack after persist+broadcast).
 *  5. Measures REST chat-history fetch latency (limit=50) after the load run.
 *
 * Run: npm run bench   (from backend/)
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MongoMemoryServer } from "mongodb-memory-server";
import io from "socket.io-client";

const PORT = 4001;
const BASE = `http://127.0.0.1:${PORT}`;
const MSGS_PER_CLIENT = 40;
const LEVELS = [10, 25, 50];

const percentile = (arr, p) => {
  const a = [...arr].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))];
};
const fmt = (n) => `${n.toFixed(1)}ms`;

async function register(username) {
  const res = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password: "benchmark-password" }),
  });
  if (!res.ok) throw new Error(`register failed for ${username}: ${await res.text()}`);
  return res.json();
}

async function login(username, timings) {
  const t0 = performance.now();
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password: "benchmark-password" }),
  });
  const json = await res.json();
  timings.push(performance.now() - t0);
  if (!res.ok) throw new Error(`login failed: ${JSON.stringify(json)}`);
  return json;
}

function connect(token) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE, { auth: { token }, transports: ["websocket"] });
    const timer = setTimeout(() => reject(new Error("connect timeout")), 10_000);
    socket.on("connect", () => { clearTimeout(timer); resolve(socket); });
    socket.on("connect_error", (e) => { clearTimeout(timer); reject(e); });
  });
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log("[bench] starting in-memory MongoDB...");
  const mongod = await MongoMemoryServer.create();
  const dbUri = mongod.getUri("chatapp_bench");

  console.log("[bench] starting backend child process...");
  const server = spawn("node", ["src/index.js"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, PORT: String(PORT), DB_URL: dbUri, JWT_SECRET: "bench-secret", CLIENT_ORIGIN: "*" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stderr.on("data", (d) => process.stderr.write(d));
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("backend did not report ready")), 30_000);
    server.stdout.on("data", (d) => {
      process.stdout.write(d);
      if (d.toString().includes("[api] ready")) { clearTimeout(timer); resolve(); }
    });
    server.on("exit", (c) => reject(new Error(`backend exited early (${c})`)));
  });

  try {
    // -- create users -------------------------------------------------------
    const total = Math.max(...LEVELS);
    const users = [];
    for (let i = 0; i < total; i++) users.push(await register(`bench_user_${i}`));

    const loginTimings = [];
    const sessions = [];
    for (const u of users) sessions.push({ ...(await login(u.user.username, loginTimings)) });

    loginTimings.sort((a, b) => a - b);
    console.log(`\n[auth] login (${loginTimings.length} reqs): p50=${fmt(percentile(loginTimings, 50))} p95=${fmt(percentile(loginTimings, 95))} (bcrypt verify on every request)`);

    // -- message load per concurrency level ---------------------------------
    const results = [];
    for (const level of LEVELS) {
      const batch = sessions.slice(0, level);
      const sockets = [];
      for (const s of batch) sockets.push(await connect(s.token));
      // drain initial presence/history broadcasts
      await wait(300);

      const rtts = [];
      let done = 0;
      const t0 = performance.now();

      await Promise.all(
        sockets.map((socket, idx) =>
          new Promise((resolveAll) => {
            let i = 0;
            const sendNext = () => {
              if (i >= MSGS_PER_CLIENT) return resolveAll();
              i += 1;
              const start = performance.now();
              socket.timeout(15_000).emit("chat:message", { text: `bench msg ${i} from client ${idx}` }, (err) => {
                if (!err) rtts.push(performance.now() - start);
                done += 1;
                sendNext();
              });
            };
            sendNext();
          })
        )
      );

      const wall = performance.now() - t0;
      sockets.forEach((s) => s.disconnect());
      await wait(200);

      results.push({
        level,
        msgs: rtts.length,
        p50: percentile(rtts, 50),
        p95: percentile(rtts, 95),
        p99: percentile(rtts, 99),
        max: Math.max(...rtts),
        throughput: rtts.length / (wall / 1000),
      });
      console.log(`[load] clients=${level} msgs=${rtts.length} p50=${fmt(results.at(-1).p50)} p95=${fmt(results.at(-1).p95)} p99=${fmt(results.at(-1).p99)} max=${fmt(results.at(-1).max)} throughput=${results.at(-1).throughput.toFixed(0)} msg/s`);
    }

    // -- REST history fetch under no extra load ------------------------------
    const s = sessions[0];
    const hist = [];
    for (let i = 0; i < 30; i++) {
      const t0 = performance.now();
      const res = await fetch(`${BASE}/api/messages?room=general&limit=50`, {
        headers: { Authorization: `Bearer ${s.token}` },
      });
      await res.json();
      hist.push(performance.now() - t0);
    }
    console.log(`\n[history] GET /api/messages?limit=50 (30 reqs): p50=${fmt(percentile(hist, 50))} p95=${fmt(percentile(hist, 95))}`);

    console.log("\n--- MARKDOWN SUMMARY ---");
    console.log("| Concurrency | Messages | p50 | p95 | p99 | Throughput |");
    console.log("|---|---|---|---|---|---|");
    for (const r of results)
      console.log(`| ${r.level} | ${r.msgs} | ${fmt(r.p50)} | ${fmt(r.p95)} | ${fmt(r.p99)} | ${r.throughput.toFixed(0)} msg/s |`);
    console.log(`\nLogin p50/p95: ${fmt(percentile(loginTimings, 50))} / ${fmt(percentile(loginTimings, 95))}`);
    console.log(`History p50/p95: ${fmt(percentile(hist, 50))} / ${fmt(percentile(hist, 95))}`);
  } finally {
    server.kill("SIGTERM");
    await mongod.stop();
  }
}

main().catch((e) => {
  console.error("[bench:fatal]", e);
  process.exit(1);
});
