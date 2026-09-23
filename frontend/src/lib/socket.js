import { io } from "socket.io-client";

const URL = import.meta.env.VITE_API_URL || "";

let socket = null;

/** Create (or reuse) the authenticated socket connection. */
export function getSocket(token, handlers = {}) {
  if (socket) return socket;

  socket = io(URL, {
    auth: { token },
    transports: ["websocket", "polling"],
    reconnection: true,
    reconnectionDelay: 500,
  });

  socket.on("connect", () => handlers.onConnect?.());
  socket.on("disconnect", (reason) => handlers.onDisconnect?.(reason));
  socket.on("connect_error", (err) => {
    // a bad/expired token should not retry forever
    if (String(err.message).includes("unauthorized")) socket.disconnect();
    handlers.onError?.(err);
  });
  return socket;
}

export function closeSocket() {
  socket?.disconnect();
  socket = null;
}
