
import { useEffect, useRef, useState } from "react";

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function MessageList({
  messages,
  me,
  typingUsers,
  hasMore,
  loadingMore,
  onLoadOlder,
  onEdit,
  onDelete,
}) {
  const containerRef = useRef(null);
  const endRef = useRef(null);
  const prevLastIdRef = useRef(null);
  const prevScrollHeightRef = useRef(null);
  const isPrependingRef = useRef(false);

  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [busyId, setBusyId] = useState(null);

  // Clipboard feedback
  const [copyFeedback, setCopyFeedback] = useState(null);
  const copyTimer = useRef(null);

  async function handleCopy(message) {
    clearTimeout(copyTimer.current);

    try {
      await navigator.clipboard.writeText(message.text);
      setCopyFeedback({
        id: message.id,
        label: "Copied!",
      });
    } catch {
      setCopyFeedback({
        id: message.id,
        label: "Copy failed",
      });
    }

    copyTimer.current = setTimeout(() => {
      setCopyFeedback(null);
    }, 1500);
  }

  useEffect(() => {
    return () => clearTimeout(copyTimer.current);
  }, []);

  async function handleLoadOlder() {
    if (containerRef.current) {
      prevScrollHeightRef.current =
        containerRef.current.scrollHeight;
      isPrependingRef.current = true;
    }

    await onLoadOlder();
  }

  function startEdit(m) {
    setEditingId(m.id);
    setEditText(m.text);
  }

  async function saveEdit(e, id) {
    e.preventDefault();
    const trimmed = editText.trim();

    if (!trimmed) return;

    setBusyId(id);

    try {
      await onEdit(id, trimmed);
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id) {
    setBusyId(id);

    try {
      await onDelete(id);
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    const container = containerRef.current;

    if (!container) return;

    if (isPrependingRef.current) {
      const diff =
        container.scrollHeight -
        (prevScrollHeightRef.current || 0);

      container.scrollTop += diff;
      isPrependingRef.current = false;
      return;
    }

    const lastMsg = messages[messages.length - 1];

    const isNewBottomMessage =
      lastMsg && lastMsg.id !== prevLastIdRef.current;

    prevLastIdRef.current = lastMsg?.id;

    if (isNewBottomMessage || typingUsers.length > 0) {
      endRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "end",
      });
    }
  }, [messages, typingUsers.length]);

  return (
    <section
      ref={containerRef}
      className="messages"
      aria-live="polite"
    >
      {hasMore && messages.length > 0 && (
        <button
          type="button"
          className="ghost load-more"
          onClick={handleLoadOlder}
          disabled={loadingMore}
        >
          {loadingMore
            ? "Loading older messages…"
            : "↑ Load older messages"}
        </button>
      )}

      {messages.length === 0 && (
        <p className="muted empty-chat">
          No messages yet. Say hello!
        </p>
      )}

      {messages.map((m) => {
        const isMine = m.username === me;
        const isEditing = editingId === m.id;

        return (
          <article
            key={m.id}
            className={`msg ${isMine ? "mine" : ""}`}
          >
            <div className="meta">
              <strong>{isMine ? "You" : m.username}</strong>
              <time>{formatTime(m.createdAt)}</time>

              {m.edited && (
                <span className="edited">(edited)</span>
              )}

              {!isEditing && (
                <span className="msg-actions">
                  <button
                    type="button"
                    className="link action-btn"
                    onClick={() => handleCopy(m)}
                    aria-label="Copy message"
                  >
                    {copyFeedback?.id === m.id
                      ? copyFeedback.label
                      : "Copy"}
                  </button>

                  {isMine && (
                    <>
                      <button
                        type="button"
                        className="link action-btn"
                        onClick={() => startEdit(m)}
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        className="link action-btn danger"
                        disabled={busyId === m.id}
                        onClick={() => handleDelete(m.id)}
                      >
                        Delete
                      </button>
                    </>
                  )}
                </span>
              )}
            </div>

            {isEditing ? (
              <form
                className="edit-form"
                onSubmit={(e) => saveEdit(e, m.id)}
              >
                <input
                  value={editText}
                  onChange={(e) =>
                    setEditText(e.target.value)
                  }
                  maxLength={2000}
                  autoFocus
                />

                <button
                  type="submit"
                  className="ghost"
                  disabled={
                    busyId === m.id || !editText.trim()
                  }
                >
                  Save
                </button>

                <button
                  type="button"
                  className="ghost"
                  onClick={() => setEditingId(null)}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <p>{m.text}</p>
            )}
          </article>
        );
      })}

      {typingUsers.length > 0 && (
        <p className="typing muted">
          {typingUsers.length === 1
            ? `${typingUsers[0]} is typing…`
            : `${typingUsers.join(", ")} are typing…`}
        </p>
      )}

      <div ref={endRef} />
    </section>
  );
}
