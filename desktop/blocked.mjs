// @ts-check
/**
 * Whether Windows is set to block this app's notifications, for it alone or for every app. A page isn't told: it hears that
 * its notification was shown. So the app looks itself, and says it where people look (Settings → Alerts, the tray's menu).
 */
import { execFile } from "node:child_process";

const ALL = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications";
const APPS = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Notifications\\Settings";
/** Where a person changes it. */
export const SETTING = "ms-settings:notifications";

/** @typedef {(...args: string[]) => Promise<string>} Ask What reg.exe prints; "" when there's no such key. */
/** @type {Ask} */
const registry = (...args) => new Promise((ok) => execFile("reg.exe", ["query", ...args], { windowsHide: true, timeout: 5_000 }, (err, out) => ok(err ? "" : out)));
const isOff = (/** @type {string} */ said) => /REG_DWORD\s+0x0\b/.test(said);

/**
 * @param {{ id: string, store: boolean, ask?: Ask }} app `id` is what Windows knows the app by; the Store's version has
 * another one, which begins with the package's name.
 */
export async function isBlocked({ id, store, ask = registry }) {
  if (isOff(await ask(ALL, "/v", "ToastEnabled"))) return true;
  const key = store ? (await ask(APPS)).split(/\r?\n/).find((l) => l.includes("\\StormCentral.")) : `${APPS}\\${id}`;
  return key ? isOff(await ask(key.trim(), "/v", "Enabled")) : false;
}
