import { AuthProvider, useAuth } from "./context/AuthContext.jsx";
import AuthPage from "./components/AuthPage.jsx";
import ChatWindow from "./components/ChatWindow.jsx";

function Gate() {
  const { user } = useAuth();
  return user ? <ChatWindow /> : <AuthPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
