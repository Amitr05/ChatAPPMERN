export default function PresenceBar({ users }) {
  if (users.length === 0) return null;
  return (
    <aside className="presence">
      {users.map((u) => (
        <span key={u} className="pill online">● {u}</span>
      ))}
    </aside>
  );
}
