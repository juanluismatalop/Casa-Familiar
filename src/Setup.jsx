import { signOut } from "firebase/auth";
import { useState } from "react";
import { auth } from "./firebase";
import { createFamily, joinFamily } from "./lib/family";
import { useSession } from "./session";

export default function Setup() {
  const { user } = useSession();
  const [name, setName] = useState("");
  const [code, setCode] = useState(new URLSearchParams(window.location.search).get("invite") || "");
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");

  const run = (kind, fn) => async () => {
    setBusy(kind);
    setError("");
    try {
      await fn(); // session.jsx detecta el nuevo familyId solo
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className="center">
      <h1>Tu familia</h1>
      <p className="muted">Crea una familia nueva o únete con un código de invitación.</p>
      <div className="box">
        <h2>Crear familia</h2>
        <input placeholder="Nombre de la familia" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn" disabled={!!busy || !name.trim()} onClick={run("create", () => createFamily(user, name))}>
          {busy === "create" ? "Creando…" : "Crear familia"}
        </button>

        <h2>Unirme con código</h2>
        <input placeholder="Código de invitación" value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="btn secondary" disabled={!!busy || !code.trim()} onClick={run("join", () => joinFamily(user, code))}>
          {busy === "join" ? "Uniéndome…" : "Unirme"}
        </button>

        {error ? <p className="error">{error}</p> : null}
        <button className="btn link" onClick={() => signOut(auth)}>Cerrar sesión</button>
      </div>
    </main>
  );
}
