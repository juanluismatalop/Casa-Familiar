import { onAuthStateChanged } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { createContext, useContext, useEffect, useState } from "react";
import { auth, db } from "./firebase";

const SessionContext = createContext({ user: undefined, fid: undefined });
export const useSession = () => useContext(SessionContext);

/** user: undefined = cargando, null = sin sesión · fid: undefined = cargando, null = sin familia */
export function SessionProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [family, setFamily] = useState({ uid: null, fid: undefined });

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u ?? null)), []);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(
      doc(db, "users", user.uid),
      (snap) =>
        setFamily({ uid: user.uid, fid: snap.exists() ? (snap.data().familyId ?? null) : null }),
      (error) => {
        console.warn("No se pudo leer users/{uid}:", error.message);
        setFamily({ uid: user.uid, fid: null });
      },
    );
  }, [user]);

  const fid = user && family.uid === user.uid ? family.fid : undefined;
  return <SessionContext.Provider value={{ user, fid }}>{children}</SessionContext.Provider>;
}
