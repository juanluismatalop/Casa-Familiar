import { signOut } from "firebase/auth";
import { collection, doc, onSnapshot, setDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import { auth, db } from "./firebase";
import { addHouse, createInvite, memberData, removeHouse, togglePresence } from "./lib/family";
import { canWriteTag, tagUrl, writeTag } from "./lib/nfc";
import { useSession } from "./session";

const hasCoords = (h) => Number.isFinite(h?.lat) && Number.isFinite(h?.lng);

function FlyTo({ target }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lng], 17, { duration: 0.8 });
  }, [target, map]);
  return null;
}

function Picker({ active, onPick }) {
  useMapEvents({ click: (e) => active && onPick(e.latlng) });
  return null;
}

export default function Home({ fid }) {
  const { user } = useSession();
  const [familyName, setFamilyName] = useState("");
  const [houses, setHouses] = useState([]);
  const [members, setMembers] = useState({});
  const [selectedId, setSelectedId] = useState(null);
  const [focus, setFocus] = useState(null); // objeto nuevo en cada selección => siempre hace zoom

  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", lat: null, lng: null });
  const [busy, setBusy] = useState(null);
  const [invite, setInvite] = useState(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const warn = (what) => (e) => console.warn(`No se pudo leer ${what}:`, e.message);
    const unsubs = [
      onSnapshot(doc(db, "families", fid), (s) => setFamilyName(s.data()?.name || ""), warn("la familia")),
      onSnapshot(
        collection(db, "families", fid, "houses"),
        (s) => setHouses(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
        warn("las casas"),
      ),
      onSnapshot(
        collection(db, "families", fid, "members"),
        (s) => setMembers(Object.fromEntries(s.docs.map((d) => [d.id, d.data()]))),
        warn("los miembros"),
      ),
    ];
    return () => unsubs.forEach((u) => u());
  }, [fid]);

  useEffect(() => {
    setDoc(doc(db, "families", fid, "members", user.uid), memberData(user), { merge: true }).catch(() => {});
  }, [fid, user]);

  // Primera casa: centra el mapa cuando llegan los datos
  useEffect(() => {
    if (focus) return;
    const first = houses.find(hasCoords);
    if (first) setFocus({ lat: first.lat, lng: first.lng });
  }, [houses]); // eslint-disable-line react-hooks/exhaustive-deps

  const nameOf = (uid) => members[uid]?.name || "Alguien";
  const presentIn = (h) => Object.keys(h.present || {}).filter((id) => h.present[id]);
  const selected = houses.find((h) => h.id === selectedId);
  const amIn = (h) => !!h?.present?.[user.uid];

  const select = (h) => {
    setSelectedId(h.id);
    if (hasCoords(h)) setFocus({ lat: h.lat, lng: h.lng });
  };

  const act = (key, fn) => async () => {
    setBusy(key);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage(e?.message || "Algo ha fallado.");
    } finally {
      setBusy(null);
    }
  };

  const saveHouse = act("save", async () => {
    if (!draft.name.trim() || draft.lat == null) throw new Error("Pon un nombre y haz clic en el mapa para situar la casa.");
    const id = await addHouse(fid, { name: draft.name.trim(), lat: draft.lat, lng: draft.lng });
    setSelectedId(id);
    setDraft({ name: "", lat: null, lng: null });
    setAdding(false);
    setMessage("Casa creada. Escribe su pegatina o copia la URL para grabarla desde el móvil.");
  });

  const color = (h) => (h.id === selectedId ? "#2563eb" : presentIn(h).length ? "#16a34a" : "#71717a");

  return (
    <div className="app">
      <header>
        <h1>🏠 {familyName || "Casa Familia"}</h1>
        <button className="btn link" onClick={() => signOut(auth)}>Salir</button>
      </header>

      <MapContainer className="map" center={[40.2, -3.7]} zoom={6} scrollWheelZoom>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FlyTo target={focus} />
        <Picker active={adding} onPick={(p) => setDraft((d) => ({ ...d, lat: p.lat, lng: p.lng }))} />
        {houses.filter(hasCoords).map((h) => (
          <CircleMarker
            key={h.id}
            center={[h.lat, h.lng]}
            radius={11}
            pathOptions={{ color: "#fff", weight: 2, fillColor: color(h), fillOpacity: 1 }}
            eventHandlers={{ click: () => select(h) }}
          >
            <Tooltip>
              {h.name}: {presentIn(h).length ? presentIn(h).map(nameOf).join(", ") : "nadie"}
            </Tooltip>
          </CircleMarker>
        ))}
        {draft.lat != null && (
          <CircleMarker center={[draft.lat, draft.lng]} radius={9} pathOptions={{ color: "#2563eb", fillOpacity: 0.4 }} />
        )}
      </MapContainer>

      <div className="content">
        {message ? <p className="notice">{message}</p> : null}

        <h2>Casas</h2>
        {houses.length ? (
          houses.map((h) => (
            <button key={h.id} className={`card ${h.id === selectedId ? "active" : ""}`} onClick={() => select(h)}>
              <strong>{h.name}</strong>
              <span className="chips">
                {presentIn(h).length ? presentIn(h).map((id) => <span key={id} className="chip on">{nameOf(id)}</span>) : <span className="muted">Nadie</span>}
              </span>
            </button>
          ))
        ) : (
          <p className="muted">Todavía no hay casas. Añade la primera.</p>
        )}

        {adding ? (
          <div className="card">
            <input placeholder="Nombre de la casa" value={draft.name} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} />
            <p className="muted">
              {draft.lat == null ? "Haz clic en el mapa para situar la casa." : `📍 ${draft.lat.toFixed(5)}, ${draft.lng.toFixed(5)}`}
            </p>
            <div className="row">
              <button className="btn" disabled={busy === "save"} onClick={saveHouse}>{busy === "save" ? "Guardando…" : "Guardar"}</button>
              <button className="btn link" onClick={() => { setAdding(false); setDraft({ name: "", lat: null, lng: null }); }}>Cancelar</button>
            </div>
          </div>
        ) : (
          <button className="btn" onClick={() => setAdding(true)}>+ Añadir casa</button>
        )}

        {selected ? (
          <>
            <h2>{selected.name}</h2>
            <p className="muted">
              {presentIn(selected).length ? `Dentro: ${presentIn(selected).map(nameOf).join(", ")}` : "No hay nadie dentro."}
            </p>
            <div className="row">
              <button
                className={`btn ${amIn(selected) ? "secondary" : ""}`}
                disabled={busy !== null}
                onClick={act("toggle", () => togglePresence(fid, selected.id, user.uid, houses))}
              >
                {amIn(selected) ? "Salir de esta casa" : "Entrar en esta casa"}
              </button>
              {canWriteTag() ? (
                <button className="btn secondary" disabled={busy !== null} onClick={act("write", async () => {
                  await writeTag(tagUrl(fid, selected.id));
                  setMessage(`Pegatina de “${selected.name}” escrita.`);
                })}>
                  {busy === "write" ? "Acerca la pegatina…" : "📲 Escribir pegatina"}
                </button>
              ) : null}
            </div>
            <p className="url">{tagUrl(fid, selected.id)}</p>
            <p className="muted">Esta es la URL que va dentro de la pegatina NFC de esta casa.</p>
            <button
              className="btn link danger"
              onClick={() => confirm(`¿Seguro que quieres borrar “${selected.name}”?`) && act("remove", async () => { setSelectedId(null); await removeHouse(fid, selected.id); })()}
            >
              Borrar casa
            </button>
          </>
        ) : null}

        <h2>Invitar</h2>
        <button className="btn secondary" disabled={busy !== null} onClick={act("invite", async () => setInvite(await createInvite(fid, user)))}>
          {busy === "invite" ? "Creando…" : "Crear código de invitación"}
        </button>
        {invite ? <p className="url">Código: {invite}</p> : null}
        <p className="muted">Cada persona es su propia cuenta. El código es de un solo uso.</p>
      </div>
    </div>
  );
}
