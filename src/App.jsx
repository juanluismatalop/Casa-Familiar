import { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import {
  collection, onSnapshot, addDoc, getDoc, getDocs, doc, setDoc,
  writeBatch, deleteField, deleteDoc,
} from "firebase/firestore";
import { auth, provider, db } from "./firebase";

/* ---------- Familias ---------- */
async function createFamily(uid, name) {
  const fref = doc(collection(db, "families"));
  const batch = writeBatch(db);
  batch.set(fref, { name, owner: uid });
  batch.set(doc(db, "families", fref.id, "members", uid), { createdAt: Date.now() });
  batch.set(doc(db, "users", uid), { familyId: fref.id });
  await batch.commit();
}

async function joinFamily(uid, code) {
  const inv = await getDoc(doc(db, "invites", code));
  if (!inv.exists()) throw new Error("Código de invitación no válido o ya usado");
  const fid = inv.data().familyId;
  const batch = writeBatch(db);
  batch.set(doc(db, "families", fid, "members", uid), { code });
  batch.set(doc(db, "users", uid), { familyId: fid });
  batch.delete(doc(db, "invites", code)); // un solo uso
  await batch.commit();
}

async function createInvite(fid) {
  const code = crypto.randomUUID().replace(/-/g, "");
  await setDoc(doc(db, "invites", code), { familyId: fid, createdAt: Date.now() });
  return code;
}

/* ---------- Presencia ---------- */
// Una persona solo puede estar en una casa a la vez.
async function togglePresence(fid, houseId, personId) {
  const housesCol = collection(db, "families", fid, "houses");
  const ref = doc(housesCol, houseId);
  const snap = await getDoc(ref);
  const inside = !!snap.data()?.present?.[personId];
  const batch = writeBatch(db);
  if (inside) {
    batch.update(ref, { [`present.${personId}`]: deleteField() });
  } else {
    const all = await getDocs(housesCol);
    all.forEach((h) => {
      if (h.data().present?.[personId]) {
        batch.update(h.ref, { [`present.${personId}`]: deleteField() });
      }
    });
    batch.update(ref, { [`present.${personId}`]: Date.now() });
  }
  await batch.commit();
}

/* ---------- Mapa ---------- */
const pin = (n, selected) =>
  L.divIcon({
    className: "pin",
    html: `<div class="pin-in ${n ? "on" : ""} ${selected ? "sel" : ""}">🏠${n || ""}</div>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });

function Fly({ target }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lng], 17, { duration: 1.2 });
  }, [target, map]);
  return null;
}

function Picker({ active, onPick }) {
  useMapEvents({ click: (e) => active && onPick(e.latlng) });
  return null;
}

/* ---------- Pantalla sin familia ---------- */
function Onboarding({ uid, initialCode }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState(initialCode || "");
  const run = (fn) => fn().catch((e) => alert(e.message));

  useEffect(() => {
    if (initialCode) {
      run(() => joinFamily(uid, initialCode)).finally(() => history.replaceState({}, "", "/"));
    }
  }, []); // eslint-disable-line

  return (
    <div className="center">
      <h1>🏠 Casa Familia</h1>
      <div className="box">
        <h2>Crear una familia</h2>
        <input placeholder="Nombre de la familia" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn" onClick={() => name.trim() && run(() => createFamily(uid, name.trim()))}>
          Crear
        </button>
      </div>
      <div className="box">
        <h2>Unirme con invitación</h2>
        <input placeholder="Código de invitación" value={code} onChange={(e) => setCode(e.target.value.trim())} />
        <button className="btn" onClick={() => code && run(() => joinFamily(uid, code))}>Unirme</button>
      </div>
      <button className="link" onClick={() => signOut(auth)}>Salir</button>
    </div>
  );
}

/* ---------- Casa de una familia ---------- */
function Home({ user, fid }) {
  const [familyName, setFamilyName] = useState("");
  const [houses, setHouses] = useState([]);
  const [people, setPeople] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: "", lat: null, lng: null });
  const [newPerson, setNewPerson] = useState("");
  const [invite, setInvite] = useState(null);

  useEffect(() => {
    const u0 = onSnapshot(doc(db, "families", fid), (s) => setFamilyName(s.data()?.name || ""));
    const u1 = onSnapshot(collection(db, "families", fid, "houses"), (s) =>
      setHouses(s.docs.map((d) => ({ id: d.id, ...d.data() })))
    );
    const u2 = onSnapshot(collection(db, "families", fid, "people"), (s) =>
      setPeople(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name)))
    );
    return () => { u0(); u1(); u2(); };
  }, [fid]);

  // Pegatina NFC: /t/<familiaId>/<casaId>/<personaId>
  useEffect(() => {
    const m = location.pathname.match(/^\/t\/([^/]+)\/([^/]+)\/([^/]+)/);
    if (!m) return;
    const go = m[1] === fid
      ? togglePresence(fid, m[2], m[3]).then(() => setSelectedId(m[2]))
      : Promise.resolve();
    go.catch((e) => alert(e.message)).finally(() => history.replaceState({}, "", "/"));
  }, [fid]);

  const peopleById = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people]);
  const selected = houses.find((h) => h.id === selectedId);
  const presentIn = (h) => Object.keys(h.present || {}).filter((id) => peopleById[id]);

  const saveHouse = async () => {
    if (!draft.name.trim() || draft.lat == null) return;
    const ref = await addDoc(collection(db, "families", fid, "houses"), {
      name: draft.name.trim(), lat: draft.lat, lng: draft.lng, present: {},
    });
    setDraft({ name: "", lat: null, lng: null });
    setAdding(false);
    setSelectedId(ref.id);
  };

  const addPerson = async () => {
    if (!newPerson.trim()) return;
    await addDoc(collection(db, "families", fid, "people"), { name: newPerson.trim() });
    setNewPerson("");
  };

  const removeHouse = async (h) => {
    if (!confirm(`¿Borrar "${h.name}"?`)) return;
    setSelectedId(null);
    await deleteDoc(doc(db, "families", fid, "houses", h.id));
  };

  return (
    <div className="app">
      <aside>
        <header>
          <h1>🏠 {familyName || "Casa Familia"}</h1>
          <button className="link" onClick={() => signOut(auth)}>Salir</button>
        </header>

        <section>
          <h2>Casas</h2>
          {houses.map((h) => {
            const inside = presentIn(h);
            return (
              <div
                key={h.id}
                className={`card ${h.id === selectedId ? "active" : ""}`}
                onClick={() => setSelectedId(h.id)}
              >
                <b>{h.name}</b>
                <div className="chips">
                  {inside.length ? (
                    inside.map((id) => <span key={id} className="chip on">{peopleById[id].name}</span>)
                  ) : (
                    <span className="muted">Nadie</span>
                  )}
                </div>
              </div>
            );
          })}

          {adding ? (
            <div className="card">
              <input
                placeholder="Nombre de la casa"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
              <p className="muted">
                {draft.lat == null ? "Toca el mapa para situarla" : `📍 ${draft.lat.toFixed(5)}, ${draft.lng.toFixed(5)}`}
              </p>
              <div className="row">
                <button className="btn" onClick={saveHouse}>Guardar</button>
                <button className="link" onClick={() => { setAdding(false); setDraft({ name: "", lat: null, lng: null }); }}>
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button className="btn" onClick={() => setAdding(true)}>+ Añadir casa</button>
          )}
        </section>

        {selected && (
          <section>
            <h2>{selected.name}</h2>
            {people.map((p) => {
              const inHere = !!selected.present?.[p.id];
              return (
                <div key={p.id} className="member">
                  <span className={`dot ${inHere ? "on" : ""}`} />
                  <span className="grow">{p.name}</span>
                  <button className="link" onClick={() => togglePresence(fid, selected.id, p.id)}>
                    {inHere ? "Salir" : "Entrar"}
                  </button>
                </div>
              );
            })}
            <details>
              <summary>URLs para pegatinas NFC</summary>
              {people.map((p) => (
                <p key={p.id} className="url">
                  <b>{p.name}</b><br />
                  {location.origin}/t/{fid}/{selected.id}/{p.id}
                </p>
              ))}
              <p className="muted">Solo funcionan para miembros de la familia con sesión iniciada.</p>
            </details>
            <button className="link danger" onClick={() => removeHouse(selected)}>Borrar casa</button>
          </section>
        )}

        <section>
          <h2>Familia</h2>
          <div className="chips">
            {people.map((p) => <span key={p.id} className="chip">{p.name}</span>)}
          </div>
          <div className="row">
            <input
              placeholder="Nuevo familiar"
              value={newPerson}
              onChange={(e) => setNewPerson(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addPerson()}
            />
            <button className="btn" onClick={addPerson}>+</button>
          </div>

          <h2>Acceso a la app</h2>
          <button
            className="btn"
            onClick={async () => setInvite(`${location.origin}/join/${await createInvite(fid)}`)}
          >
            Invitar a un familiar
          </button>
          {invite && (
            <>
              <p className="code">{invite}</p>
              <p className="muted">De un solo uso. Quien lo abra con su cuenta de Google entra en esta familia.</p>
            </>
          )}
        </section>
      </aside>

      <MapContainer center={[40.2, -3.7]} zoom={6} className="map">
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution="&copy; OpenStreetMap"
        />
        <Fly target={selected} />
        <Picker active={adding} onPick={(ll) => setDraft((d) => ({ ...d, lat: ll.lat, lng: ll.lng }))} />
        {houses.map((h) => (
          <Marker
            key={h.id}
            position={[h.lat, h.lng]}
            icon={pin(presentIn(h).length, h.id === selectedId)}
            eventHandlers={{ click: () => setSelectedId(h.id) }}
          />
        ))}
        {draft.lat != null && <Marker position={[draft.lat, draft.lng]} icon={pin(0, true)} />}
      </MapContainer>
    </div>
  );
}

/* ---------- Raíz: sesión + familia ---------- */
export default function App() {
  const [user, setUser] = useState(undefined);
  const [fid, setFid] = useState(undefined); // undefined = cargando, null = sin familia

  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    if (!user) { setFid(undefined); return; }
    return onSnapshot(doc(db, "users", user.uid), (s) => setFid(s.exists() ? s.data().familyId : null));
  }, [user]);

  if (user === undefined) return <div className="center">Cargando…</div>;
  if (!user)
    return (
      <div className="center">
        <h1>🏠 Casa Familia</h1>
        <button className="btn" onClick={() => signInWithPopup(auth, provider)}>Entrar con Google</button>
      </div>
    );
  if (fid === undefined) return <div className="center">Cargando…</div>;
  if (fid === null) {
    const m = location.pathname.match(/^\/join\/([^/]+)/);
    return <Onboarding uid={user.uid} initialCode={m?.[1]} />;
  }
  return <Home user={user} fid={fid} />;
}