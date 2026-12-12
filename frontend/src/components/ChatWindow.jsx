import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { getSocket, closeSocket } from "../lib/socket.js";
import { api } from "../lib/api.js";
import Sidebar, { dmRoomId } from "./Sidebar.jsx";
import MessageList from "./MessageList.jsx";
import MessageInput from "./MessageInput.jsx";
import PresenceBar from "./PresenceBar.jsx";

export default function ChatWindow() {
  const { user, token, logout } = useAuth();
  const roomsStorageKey = `chatapp.rooms.${user.id}`;
  const [rooms, setRooms] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(roomsStorageKey));
      if (Array.isArray(saved) && saved.length > 0) {
        return saved.includes("general") ? saved : ["general", ...saved];
      }
    } catch {
      // ignore invalid storage
    }
    return ["general"];
  });
  const [activeRoom, setActiveRoom] = useState("general");
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [users, setUsers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]);
  const [unread, setUnread] = useState({});
  const [connected, setConnected] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const socketRef = useRef(null);
  const activeRoomRef = useRef(activeRoom);
  const roomsRef = useRef(rooms);
  const typingTimers = useRef(new Map());

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  useEffect(() => {
    roomsRef.current = rooms;
    localStorage.setItem(roomsStorageKey, JSON.stringify(rooms));
  }, [rooms, roomsStorageKey]);

  const joinRoomById = useCallback((roomId) => {
    setRooms((prev) => (prev.includes(roomId) ? prev : [...prev, roomId]));
    setActiveRoom(roomId);
  }, []);

  const activeDmUser = useMemo(() => {
    if (!activeRoom.startsWith("dm:")) return null;
    return users.find((u) => dmRoomId(user.id, u.id) === activeRoom) || null;
  }, [activeRoom, users, user.id]);

  const fetchUsers = useCallback(() => {
    api("/api/users", { token })
      .then((d) => setUsers(d.users || []))
      .catch(() => {});
  }, [token]);

  // Load registered users on mount
  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Load room history when switching rooms
  useEffect(() => {
    setMessages([]);
    setTypingUsers([]);
    setHasMore(true);
    setUnread((prev) => {
      if (!prev[activeRoom]) return prev;
      const next = { ...prev };
      delete next[activeRoom];
      return next;
    });

    api(`/api/messages?room=${encodeURIComponent(activeRoom)}&limit=50`, { token })
      .then((d) => {
        setMessages(d.messages);
        if (d.messages.length < 50) setHasMore(false);
      })
      .catch(() => {});

    if (socketRef.current?.connected) {
      socketRef.current.emit("chat:join", { room: activeRoom });
    }
  }, [activeRoom, token]);

  const loadOlderMessages = useCallback(async () => {
    if (loadingMore || !hasMore || messages.length === 0) return;
    const oldest = messages[0];
    if (!oldest?.createdAt) return;

    setLoadingMore(true);
    try {
      const data = await api(
        `/api/messages?room=${encodeURIComponent(activeRoom)}&limit=50&before=${encodeURIComponent(oldest.createdAt)}`,
        { token }
      );
      if (data.messages && data.messages.length > 0) {
        setMessages((prev) => {
          const byId = new Map(data.messages.map((m) => [m.id, m]));
          for (const m of prev) byId.set(m.id, m);
          return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        });
        if (data.messages.length < 50) setHasMore(false);
      } else {
        setHasMore(false);
      }
    } catch {
      // Keep existing messages on network error
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, messages, activeRoom, token]);

  // Single persistent Socket.IO connection
  useEffect(() => {
    const socket = getSocket(token, {
      onConnect: () => setConnected(true),
      onDisconnect: () => setConnected(false),
    });
    socketRef.current = socket;

    const stopTyping = (username) => {
      setTypingUsers((prev) => prev.filter((u) => u !== username));
    };

    const onConnect = () => {
      for (const r of roomsRef.current) {
        socket.emit("chat:join", { room: r });
      }
      if (!roomsRef.current.includes(activeRoomRef.current)) {
        socket.emit("chat:join", { room: activeRoomRef.current });
      }
    };

    const onHistory = ({ room, messages: history }) => {
      if (room !== activeRoomRef.current) return;
      setMessages((prev) => {
        const byId = new Map(prev.map((m) => [m.id, m]));
        for (const m of history) byId.set(m.id, m);
        return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      });
    };

    const onMessage = (m) => {
      if (m.room === activeRoomRef.current) {
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      } else if (m.username !== user.username) {
        setUnread((prev) => ({ ...prev, [m.room]: (prev[m.room] || 0) + 1 }));
      }
    };

    const onMessageUpdated = (updated) => {
      if (updated.room !== activeRoomRef.current) return;
      setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    };

    const onMessageDeleted = ({ id, room }) => {
      if (room !== activeRoomRef.current) return;
      setMessages((prev) => prev.filter((m) => m.id !== id));
    };

    const onPresence = ({ users: online }) => {
      setOnlineUsers(online.map((u) => u.username).sort());
    };

    const onUsersUpdated = () => {
      fetchUsers();
    };

    const onTyping = ({ room, username, isTyping }) => {
      if (room !== activeRoomRef.current || username === user.username) return;
      clearTimeout(typingTimers.current.get(username));
      if (isTyping) {
        setTypingUsers((prev) => (prev.includes(username) ? prev : [...prev, username]));
        typingTimers.current.set(username, setTimeout(() => stopTyping(username), 3000));
      } else {
        stopTyping(username);
      }
    };

    socket.on("connect", onConnect);
    socket.on("chat:history", onHistory);
    socket.on("chat:message", onMessage);
    socket.on("chat:message:updated", onMessageUpdated);
    socket.on("chat:message:deleted", onMessageDeleted);
    socket.on("presence:state", onPresence);
    socket.on("users:updated", onUsersUpdated);
    socket.on("chat:typing", onTyping);

    return () => {
      typingTimers.current.forEach((t) => clearTimeout(t));
      typingTimers.current.clear();
      socket.off("connect", onConnect);
      socket.off("chat:history", onHistory);
      socket.off("chat:message", onMessage);
      socket.off("chat:message:updated", onMessageUpdated);
      socket.off("chat:message:deleted", onMessageDeleted);
      socket.off("presence:state", onPresence);
      socket.off("users:updated", onUsersUpdated);
      socket.off("chat:typing", onTyping);
      closeSocket();
      socketRef.current = null;
    };
  }, [token, user.username, fetchUsers]);

  function sendMessage(text) {
    const socket = socketRef.current;
    if (!socket) return;
    return new Promise((resolve) => {
      socket.timeout(10_000).emit("chat:message", { room: activeRoom, text }, (err) => resolve(!err));
    });
  }

  function sendTyping(isTyping) {
    socketRef.current?.emit("chat:typing", { room: activeRoom, isTyping });
  }

  async function editMessage(id, text) {
    const { message } = await api(`/api/messages/${id}`, {
      method: "PATCH",
      body: { text },
      token,
    });
    setMessages((prev) => prev.map((m) => (m.id === id ? message : m)));
  }

  async function deleteMessage(id) {
    await api(`/api/messages/${id}`, { method: "DELETE", token });
    setMessages((prev) => prev.filter((m) => m.id !== id));
  }

  const isDm = activeRoom.startsWith("dm:");
  const chatTitle = isDm
    ? `@ ${activeDmUser?.username || "Direct Message"}`
    : `# ${activeRoom}`;
  const inputPlaceholder = isDm
    ? `Message @${activeDmUser?.username || "user"}…`
    : `Message #${activeRoom}…`;

  function copyRoomId() {
    navigator.clipboard?.writeText(activeRoom).then(() => {
      setCopiedRoom(true);
      setTimeout(() => setCopiedRoom(false), 1500);
    });
  }

  return (
    <div className="app-shell">
      <Sidebar
        me={user}
        rooms={rooms}
        users={users}
        onlineUsers={onlineUsers}
        activeRoom={activeRoom}
        unread={unread}
        onSelectRoom={setActiveRoom}
        onJoinRoom={joinRoomById}
      />

      <main className="chat">
        <header className="chat-header">
          <div>
            <div className="header-title-row">
              <h1>{chatTitle}</h1>
              {!isDm && (
                <button type="button" className="ghost copy-btn" onClick={copyRoomId}>
                  {copiedRoom ? "Copied!" : "Copy ID"}
                </button>
              )}
            </div>
            <p className="muted">
              {connected ? "● connected" : "○ reconnecting…"} · {onlineUsers.length} online
            </p>
          </div>
          <div className="header-right">
            <span className="pill">{user.username}</span>
            <button className="ghost" onClick={logout}>Log out</button>
          </div>
        </header>

        {activeRoom === "general" && <PresenceBar users={onlineUsers} />}

        <MessageList
          messages={messages}
          me={user.username}
          typingUsers={typingUsers}
          hasMore={hasMore}
          loadingMore={loadingMore}
          onLoadOlder={loadOlderMessages}
          onEdit={editMessage}
          onDelete={deleteMessage}
        />

        <MessageInput
          onSend={sendMessage}
          onTyping={sendTyping}
          disabled={!connected}
          placeholder={inputPlaceholder}
        />
      </main>
    </div>
  );
}
