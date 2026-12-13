import { collection, getDocs } from "firebase/firestore";
import { useEffect, useRef, useState } from "react";
import { db } from "./firebase";
import { togglePresence } from "./lib/family";
import { useSession } from "./session";

/** Pantalla que se abre al acercar el móvil a una pegatina: /casa/{fid}/{hid} */
export default function Tag({ tag, onDone }) {
  const { user, fid } = useSession();
  const [result, setResult] = useState(null); // { ok, text }
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return; // evita alternar dos veces con StrictMode
    ran.current = true;

    (async () => {
      try {
        if (tag.fid !== fid) throw new Error("Esa pegatina pertenece a otra familia.");
        const snap = await getDocs(collection(db, "families", fid, "houses"));
        const houses = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const house = houses.find((h) => h.id === tag.hid);
        if (!house) throw new Error("Esa casa ya no existe.");

        const inside = await togglePresence(fid, house.id, user.uid, houses);
        setResult({
          ok: true,
          icon: inside ? "✅" : "👋",
          text: inside ? `Has entrado en ${house.name}` : `Has salido de ${house.name}`,
        });
      } catch (e) {
        setResult({ ok: false, icon: "⚠️", text: e.message });
      }
    })();
  }, [tag, fid, user]);

  return (
    <main className="center">
      <div className="logo">{result ? result.icon : "…"}</div>
      <h1>{result ? result.text : "Marcando presencia…"}</h1>
      <button className="btn" onClick={onDone}>Ver el mapa</button>
    </main>
  );
}
