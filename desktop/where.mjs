// @ts-check
/**
 * Where this computer is, while the page is put away (rest.mjs) for somebody whose place moves with it. Only a page may ask
 * the system, so one with nothing in it does, out of sight, for as long as the answer takes. It has a session of its own:
 * nothing of the app's, and allowed nothing else.
 */
import { BrowserWindow, session } from "electron";
import { fileURLToPath } from "node:url";

const PAGE = fileURLToPath(new URL("./where.html", import.meta.url));
const PATIENCE_MS = 20_000;
/** As the page takes them (lib/device-position): newer than this, and closer. */
const FRESH_MS = 2 * 60_000, VAGUE_M = 10_000;
const ASK = `new Promise((ok) => navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude, within: p.coords.accuracy, at: p.timestamp }), (e) => ok("code " + e.code), { enableHighAccuracy: true, maximumAge: 30000, timeout: ${PATIENCE_MS} }))`;

/** @param {unknown} v @param {number} now @returns {{ lat: number, lon: number } | null} */
export function usable(v, now) {
  if (!v || typeof v !== "object") return null;
  const { lat, lon, within, at } = /** @type {Record<string, unknown>} */ (v);
  if (typeof lat !== "number" || typeof lon !== "number" || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return null;
  return typeof within === "number" && within > 0 && within <= VAGUE_M && typeof at === "number" && now - at <= FRESH_MS ? { lat, lon } : null;
}

/** Null when nobody can say. @param {(line: string) => void} log */
export async function askWhere(log) {
  const own = session.fromPartition("where");
  own.setPermissionRequestHandler((_wc, permission, answer) => answer(permission === "geolocation"));
  own.setPermissionCheckHandler((_wc, permission) => permission === "geolocation");
  const win = new BrowserWindow({ show: false, width: 100, height: 100, skipTaskbar: true, webPreferences: { session: own, sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let late;
  try {
    const asked = win.loadFile(PAGE).then(() => win.webContents.executeJavaScript(ASK));
    asked.catch(() => {});
    const said = await Promise.race([asked, new Promise((ok) => (late = setTimeout(ok, PATIENCE_MS + 5_000, "nothing")))]);
    const at = usable(said, Date.now());
    if (!at) log(`where: ${typeof said === "string" ? said : "too old or too vague"}`);
    return at;
  } catch (err) {
    log(`where: ${err}`);
    return null;
  } finally {
    clearTimeout(late);
    if (!win.isDestroyed()) win.destroy();
  }
}
