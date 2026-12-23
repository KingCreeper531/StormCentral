// @ts-check
/**
 * Which addresses the window for outside pages (outside.mjs) may open and load, and what its bar says about them.
 * Kept free of Electron so it can be tested (outside-url.test.mjs).
 */

/** @typedef {{ url: string, bar: string | null, lang: "en" | "es" }} OutsideRequest */

/** This computer and the networks around it. The app's own server answers there. @param {string} host as in URL.hostname */
function isNearby(host) {
  const name = host.toLowerCase().replace(/\.$/, "");
  if (name.startsWith("[")) {
    const v6 = name.slice(1, -1);
    // Loopback, "any", link-local, private, and IPv4 written as IPv6.
    return /^::(1)?$/.test(v6) || /^::ffff:/.test(v6) || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6);
  }
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(name);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  return !name.includes(".") || /\.(localhost|local|internal|home\.arpa|lan|home)$/.test(name);
}

/** The https address to open, or null. @param {unknown} raw @returns {string | null} */
export function outsideUrl(raw) {
  if (typeof raw !== "string" || raw.length > 4000) return null;
  try {
    const u = new URL(raw);
    // Sites answer https at the address they gave without it.
    if (u.protocol === "http:" && !u.port) u.protocol = "https:";
    return u.protocol === "https:" && !u.username && !u.password && !isNearby(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * What to do with a request the page makes, as Electron's webRequest wants it: https goes, a whole page without it
 * is asked for with it, and the rest is stopped.
 * @param {string} url @param {string} type Electron's resourceType
 * @returns {{ cancel?: boolean, redirectURL?: string }}
 */
export function screenRequest(url, type) {
  try {
    const u = new URL(url);
    if (u.protocol === "data:" || u.protocol === "blob:") return {};
    if ((u.protocol === "https:" || u.protocol === "wss:") && !isNearby(u.hostname)) return {};
    const secure = type === "mainFrame" ? outsideUrl(url) : null;
    return secure ? { redirectURL: secure } : { cancel: true };
  } catch {
    return { cancel: true };
  }
}

/** The site, and what comes after it. A name in other letters stays spelled out (xn--…), so none can pass for another. @param {string} url */
export function addressParts(url) {
  const u = new URL(url);
  return { host: u.host, rest: `${u.pathname}${u.search}`.replace(/^\/$/, "") };
}

/** What the page sent over the bridge, checked. @param {unknown} value @returns {OutsideRequest | null} */
export function parseOutsideRequest(value) {
  if (typeof value !== "object" || value === null) return null;
  const { url, bar, lang } = /** @type {Record<string, unknown>} */ (value);
  const href = outsideUrl(url);
  if (!href) return null;
  return { url: href, bar: typeof bar === "string" && /^#[0-9a-f]{6}$/i.test(bar) ? bar : null, lang: lang === "es" ? "es" : "en" };
}

/** The bar in the color the app's own frame has (whatever theme set it), with text that reads on it. @param {string | null} bar */
export function barColors(bar) {
  // The built-in frame (FRAME_COLOR in src/lib/theme.ts).
  const back = bar ?? "#101c34";
  const n = parseInt(back.slice(1), 16);
  const light = ((n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255)) / 10 > 140;
  return light ? { back, ink: "#14171c", muted: "#474c55", hover: "rgba(0,0,0,.09)" } : { back, ink: "#ffffff", muted: "#b9c3d6", hover: "rgba(255,255,255,.14)" };
}
