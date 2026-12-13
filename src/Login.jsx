import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
} from "firebase/auth";
import { useState } from "react";
import { auth, provider } from "./firebase";

const errors = {
  "auth/invalid-credential": "Correo o contraseña incorrectos.",
  "auth/invalid-email": "El correo no tiene un formato válido.",
  "auth/email-already-in-use": "Ese correo ya tiene cuenta. Pulsa “Entrar”.",
  "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
  "auth/network-request-failed": "Sin conexión. Revisa tu red.",
  "auth/too-many-requests": "Demasiados intentos. Espera un momento.",
  "auth/popup-closed-by-user": "",
};

export default function Login() {
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = (fn) => async () => {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e.code in errors ? errors[e.code] : e.message);
    } finally {
      setBusy(false);
    }
  };

  const withEmail = (create) =>
    run(() => {
      if (!email.trim() || !pass) throw new Error("Escribe tu correo y tu contraseña.");
      return (create ? createUserWithEmailAndPassword : signInWithEmailAndPassword)(
        auth,
        email.trim(),
        pass,
      );
    });

  return (
    <main className="center">
      <div className="logo">🏠</div>
      <h1>Casa Familia</h1>
      <p className="muted">Quién está en casa, en tiempo real.</p>

      <div className="box">
        <button className="btn google" disabled={busy} onClick={run(() => signInWithPopup(auth, provider))}>
          Continuar con Google
        </button>
        <div className="or">o con correo</div>
        <input placeholder="Correo" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input
          placeholder="Contraseña"
          type="password"
          autoComplete="current-password"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && withEmail(false)()}
        />
        {error ? <p className="error">{error}</p> : null}
        <button className="btn" disabled={busy} onClick={withEmail(false)}>Entrar</button>
        <button className="btn link" disabled={busy} onClick={withEmail(true)}>Crear cuenta</button>
      </div>
    </main>
  );
}
