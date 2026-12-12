import { useState } from "react";

export function dmRoomId(userIdA, userIdB) {
  return `dm:${[String(userIdA), String(userIdB)].sort().join("_")}`;
}

function generateRoomId() {
  return `room-${Math.random().toString(36).slice(2, 7)}`;
}

export default function Sidebar({
  me,
  rooms,
  users,
  onlineUsers,
  activeRoom,
  unread,
  onSelectRoom,
  onJoinRoom,
}) {
  const [roomInput, setRoomInput] = useState("");
  const [roomError, setRoomError] = useState("");
  const onlineSet = new Set(onlineUsers);

  function handleJoinSubmit(e) {
    e.preventDefault();
    const cleaned = roomInput.trim();
    if (!/^[a-zA-Z0-9_-]{1,50}$/.test(cleaned)) {
      setRoomError("Use 1–50 letters, numbers, - or _");
      return;
    }
    setRoomError("");
    setRoomInput("");
    onJoinRoom(cleaned);
  }

  function handleCreateRoom() {
    setRoomError("");
    onJoinRoom(generateRoomId());
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <h2>SocketChat</h2>
        <span className="pill">{me.username}</span>
      </div>

      <div className="sidebar-section">
        <div className="sidebar-label-row">
          <p className="sidebar-label">Rooms</p>
          <button type="button" className="link action-btn" onClick={handleCreateRoom}>
            + New ID
          </button>
        </div>

        <form className="room-form" onSubmit={handleJoinSubmit}>
          <input
            value={roomInput}
            onChange={(e) => setRoomInput(e.target.value)}
            placeholder="Enter Room ID…"
            maxLength={50}
            aria-label="Room ID"
          />
          <button type="submit" className="ghost">Join</button>
        </form>
        {roomError && <p className="error room-err">{roomError}</p>}

        {rooms.map((room) => (
          <button
            key={room}
            type="button"
            className={`nav-item ${activeRoom === room ? "active" : ""}`}
            onClick={() => onSelectRoom(room)}
          >
            <span># {room}</span>
            {unread[room] > 0 && <span className="badge">{unread[room]}</span>}
          </button>
        ))}
      </div>

      <div className="sidebar-section">
        <p className="sidebar-label">Direct Messages</p>
        {users.length === 0 ? (
          <p className="muted sidebar-empty">No other users yet</p>
        ) : (
          users.map((u) => {
            const room = dmRoomId(me.id, u.id);
            const isOnline = onlineSet.has(u.username);
            const count = unread[room] || 0;
            return (
              <button
                key={u.id}
                type="button"
                className={`nav-item ${activeRoom === room ? "active" : ""}`}
                onClick={() => onSelectRoom(room)}
              >
                <span className="nav-user">
                  <span className={`dot ${isOnline ? "online" : ""}`} />
                  {u.username}
                </span>
                {count > 0 && <span className="badge">{count}</span>}
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
