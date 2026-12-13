// Una pegatina = una casa. Al acercar el móvil, el sistema abre esta URL
// y la web marca entrada/salida de la cuenta con sesión iniciada.
export const WEB_URL = window.location.origin;

export const tagUrl = (fid, hid) => `${WEB_URL}/casa/${fid}/${hid}`;

export function parseTagPath(pathname) {
  const m = /^\/casa\/([^/]+)\/([^/]+)\/?$/.exec(pathname);
  return m ? { fid: m[1], hid: m[2] } : null;
}

// Escribir pegatinas solo funciona en Chrome para Android (Web NFC) con HTTPS.
export const canWriteTag = () => typeof window !== "undefined" && "NDEFReader" in window;

export async function writeTag(url) {
  if (!canWriteTag()) throw new Error("Escribir NFC solo funciona en Chrome para Android.");
  const ndef = new window.NDEFReader();
  await ndef.write({ records: [{ recordType: "url", data: url }] });
}
