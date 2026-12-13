import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  FieldPath,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db } from "../firebase";

export const memberData = (user) => ({
  name: user.displayName || user.email?.split("@")[0] || "Sin nombre",
  photoURL: user.photoURL ?? null,
});

export async function createFamily(user, name) {
  const ref = doc(collection(db, "families"));
  await setDoc(ref, { name: name.trim(), ownerUid: user.uid, createdAt: serverTimestamp() });
  await setDoc(doc(db, "families", ref.id, "members", user.uid), memberData(user));
  await setDoc(doc(db, "users", user.uid), { familyId: ref.id }, { merge: true });
  return ref.id;
}

export async function createInvite(fid, user) {
  const ref = doc(collection(db, "invites"));
  await setDoc(ref, { fid, createdBy: user.uid, createdAt: serverTimestamp() });
  return ref.id;
}

export async function joinFamily(user, code) {
  const inviteRef = doc(db, "invites", code.trim());
  const invite = await getDoc(inviteRef).catch(() => null);
  if (!invite?.exists()) throw new Error("La invitación no es válida o ya se usó.");

  const fid = invite.data().fid;
  await setDoc(doc(db, "families", fid, "members", user.uid), {
    ...memberData(user),
    inviteCode: inviteRef.id,
  });
  await deleteDoc(inviteRef).catch(() => {});
  await setDoc(doc(db, "users", user.uid), { familyId: fid }, { merge: true });
  return fid;
}

export const addHouse = async (fid, { name, lat, lng }) =>
  (
    await addDoc(collection(db, "families", fid, "houses"), {
      name,
      lat,
      lng,
      present: {},
      createdAt: serverTimestamp(),
    })
  ).id;

export const removeHouse = (fid, hid) => deleteDoc(doc(db, "families", fid, "houses", hid));

/**
 * Alterna la presencia de `uid` en la casa. Devuelve true si ahora está DENTRO.
 * Al entrar, sale de las demás casas (`houses` = lista actual de casas).
 */
export async function togglePresence(fid, hid, uid, houses = []) {
  const ref = doc(db, "families", fid, "houses", hid);

  const inside = await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Esa casa ya no existe.");
    const wasInside = !!snap.data().present?.[uid];
    tx.update(ref, new FieldPath("present", uid), wasInside ? deleteField() : true);
    return !wasInside;
  });

  if (inside) {
    await Promise.all(
      houses
        .filter((h) => h.id !== hid && h.present?.[uid])
        .map((h) =>
          updateDoc(
            doc(db, "families", fid, "houses", h.id),
            new FieldPath("present", uid),
            deleteField(),
          ),
        ),
    );
  }
  return inside;
}
