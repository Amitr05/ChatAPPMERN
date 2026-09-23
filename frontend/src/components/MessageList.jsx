import { useEffect, useRef } from "react";

function formatTime(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function MessageList({ messages, me, typingUsers }) {
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, typingUsers.length]);

  return (
    <section className="messages" aria-live="polite">
      {messages.map((m) => (
        <article key={m.id} className={`msg ${m.username === me ? "mine" : ""}`}>
          <div className="meta">
            <strong>{m.username === me ? "You" : m.username}</strong>
            <time>{formatTime(m.createdAt)}</time>
          </div>
          <p>{m.text}</p>
        </article>
      ))}

      {typingUsers.length > 0 && (
        <p className="typing muted">
          {typingUsers.length === 1 ? `${typingUsers[0]} is typing…` : `${typingUsers.join(", ")} are typing…`}
        </p>
      )}
      <div ref={endRef} />
    </section>
  );
}
