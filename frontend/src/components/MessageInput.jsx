import { useRef, useState } from "react";

export default function MessageInput({ onSend, onTyping, disabled, placeholder = "Type a message…" }) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const typingStop = useRef(null);

  function handleChange(e) {
    setText(e.target.value);
    onTyping(true);
    clearTimeout(typingStop.current);
    typingStop.current = setTimeout(() => onTyping(false), 1500); // throttle stop events
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    clearTimeout(typingStop.current);
    onTyping(false);
    const ok = await onSend(value);
    if (ok) setText("");
    setSending(false);
  }

  return (
    <form className="composer" onSubmit={handleSubmit}>
      <input
        value={text}
        onChange={handleChange}
        placeholder={disabled ? "Waiting for connection…" : placeholder}
        maxLength={2000}
        disabled={disabled}
        aria-label="Message"
      />
      <button disabled={disabled || sending || !text.trim()}>
        {sending ? "…" : "Send"}
      </button>
    </form>
  );
}
