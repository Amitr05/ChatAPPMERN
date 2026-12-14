
import { useEffect, useRef, useState } from "react";

const MAX_LENGTH = 2000;

export default function MessageInput({
  onSend,
  onTyping,
  disabled,
  placeholder = "Type a message…",
}) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const typingStop = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    return () => clearTimeout(typingStop.current);
  }, []);

  function handleChange(e) {
    const value = e.target.value;

    setText(value);
    clearTimeout(typingStop.current);

    onTyping(Boolean(value.trim()));

    if (value.trim()) {
      typingStop.current = setTimeout(
        () => onTyping(false),
        1500
      );
    }
  }

  // Clear the current unsent message
  function handleClear() {
    setText("");
    clearTimeout(typingStop.current);
    onTyping(false);
    inputRef.current?.focus();
  }

  async function handleSubmit(e) {
    e.preventDefault();

    const value = text.trim();

    if (!value || sending || disabled) return;

    setSending(true);
    clearTimeout(typingStop.current);
    onTyping(false);

    try {
      const ok = await onSend(value);

      if (ok) setText("");
    } finally {
      setSending(false);
    }
  }

  return (
    <form
      className="composer"
      onSubmit={handleSubmit}
    >
      <div
        style={{
          flex: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          gap: "5px",
        }}
      >
        <input
          ref={inputRef}
          value={text}
          onChange={handleChange}
          placeholder={
            disabled
              ? "Waiting for connection…"
              : placeholder
          }
          maxLength={MAX_LENGTH}
          disabled={disabled || sending}
          aria-label="Message"
          aria-describedby="message-character-count"
          style={{ width: "100%", boxSizing: "border-box" }}
        />

        <span
          id="message-character-count"
          className="muted"
          style={{
            fontSize: "11px",
            textAlign: "right",
            color:
              text.length >= 1900
                ? "#ef4444"
                : undefined,
          }}
        >
          {text.length}/{MAX_LENGTH}
        </span>
      </div>

      {text.length > 0 && (
        <button
          type="button"
          className="ghost"
          onClick={handleClear}
          disabled={disabled || sending}
          aria-label="Clear unsent message"
        >
          Clear
        </button>
      )}

      <button
        type="submit"
        disabled={
          disabled || sending || !text.trim()
        }
      >
        {sending ? "…" : "Send"}
      </button>
    </form>
  );
}
