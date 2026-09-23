import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { getSocket, closeSocket } from "../lib/socket.js";
import { api } from "../lib/api.js";
import MessageList from "./MessageList.jsx";
import MessageInput from "./MessageInput.jsx";
import PresenceBar from "./PresenceBar.jsx";

const ROOM = "general";

export default function ChatWindow() {
  const { user, token, logout } = useAuth();
  const [messages, setMessages] = useState([]);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]); // usernames currently typing (not me)
  const [connected, setConnected] = useState(false);
  const socketRef = useRef(null);
  const typingTimers = useRef(new Map());

  const upsertMessage = useCallback((m) => {
    setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
  }, []);

  useEffect(() => {
    // 1) history over REST (authoritative, paginated) — renders instantly
    api(`/api/messages?room=${ROOM}&limit=50`, { token })
      .then((d) => setMessages(d.messages))
      .catch(() => {});

    // 2) live events over Socket.IO
    const socket = getSocket(token, { onConnect: () => setConnected(true), onDisconnect: () => setConnected(false) });
    socketRef.current = socket;

    const stopTyping = (username) => {
      setTypingUsers((prev) => prev.filter((u) => u !== username));
    };

    socket.on("connect", () => socket.emit("chat:join", { room: ROOM }));
    socket.on("chat:history", ({ messages: history }) => {
      setMessages((prev) => {
        const byId = new Map(prev.map((m) => [m.id, m]));
        for (const m of history) byId.set(m.id, m);
        return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      });
    });
    socket.on("chat:message", upsertMessage);
    socket.on("presence:state", ({ users }) => setOnlineUsers(users.map((u) => u.username).sort()));
    socket.on("chat:typing", ({ username, isTyping }) => {
      if (username === user.username) return;
      clearTimeout(typingTimers.current.get(username));
      if (isTyping) {
        setTypingUsers((prev) => (prev.includes(username) ? prev : [...prev, username]));
        typingTimers.current.set(username, setTimeout(() => stopTyping(username), 3000));
      } else stopTyping(username);
    });

    return () => {
      Object.entries(typingTimers.current).forEach(([, t]) => clearTimeout(t));
      closeSocket();
      socketRef.current = null;
    };
  }, [token, user.username, upsertMessage]);

  function sendMessage(text) {
    const socket = socketRef.current;
    if (!socket) return;
    return new Promise((resolve) => {
      socket.timeout(10_000).emit("chat:message", { text }, (err) => resolve(!err));
    });
  }

  function sendTyping(isTyping) {
    socketRef.current?.emit("chat:typing", { isTyping });
  }

  return (
    <main className="chat">
      <header className="chat-header">
        <div>
          <h1># {ROOM}</h1>
          <p className="muted">
            {connected ? "● connected" : "○ reconnecting…"} · {onlineUsers.length} online
          </p>
        </div>
        <div className="header-right">
          <span className="pill">{user.username}</span>
          <button className="ghost" onClick={logout}>Log out</button>
        </div>
      </header>

      <PresenceBar users={onlineUsers} />

      <MessageList messages={messages} me={user.username} typingUsers={typingUsers} />

      <MessageInput onSend={sendMessage} onTyping={sendTyping} disabled={!connected} />
    </main>
  );
}
