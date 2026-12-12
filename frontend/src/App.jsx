import { AuthProvider, useAuth } from "./context/AuthContext.jsx";
import AuthPage from "./components/AuthPage.jsx";
import ChatWindow from "./components/ChatWindow.jsx";

function Gate() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <main className="auth">
        <p className="muted">Loading SocketChat…</p>
      </main>
    );
  }
  return user ? <ChatWindow /> : <AuthPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
