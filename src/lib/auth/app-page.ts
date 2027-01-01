import "server-only";
import { googleConfig } from "./google";
import type { Problem } from "./arrive";

/** The Android app's own name for itself (android/app/build.gradle). */
const ANDROID_APP = "io.github.kingcreeper531.stormcentral";

const WORDS = {
  en: {
    title: "Type this in the app",
    lead: "Go back to Storm Central and type these six digits there. They work once, for 10 minutes.",
    open: "Open Storm Central",
    never: "Don't give them to anybody. Nobody from Storm Central will ever ask you for them. Did somebody send you the link that led here? Then close this page.",
    no: "Not signed in",
    cancelled: "You stopped at Google. Nothing was changed.",
    late: "That took too long. Go back to the app and start again.",
    setup: "Signing in with Google doesn't work on this server at the moment.",
    busy: "Too many tries from this connection. Try again in a few minutes.",
    google: "Google didn't answer as it should. Go back to the app and try again in a moment.",
  },
  es: {
    title: "Escribe esto en la app",
    lead: "Vuelve a Storm Central y escribe allí estos seis dígitos. Sirven una vez, durante 10 minutos.",
    open: "Abrir Storm Central",
    never: "No se los des a nadie. Nadie de Storm Central te los pedirá nunca. ¿Alguien te envió el enlace que te trajo aquí? Entonces cierra esta página.",
    no: "No has iniciado sesión",
    cancelled: "Te detuviste en Google. No se cambió nada.",
    late: "Tardó demasiado. Vuelve a la app y empieza de nuevo.",
    setup: "Iniciar sesión con Google no funciona en este servidor en este momento.",
    busy: "Demasiados intentos desde esta conexión. Inténtalo de nuevo en unos minutos.",
    google: "Google no respondió como debía. Vuelve a la app e inténtalo de nuevo en un momento.",
  },
} as const;

const STYLE = `:root{color-scheme:light dark;--page:#f3f5f8;--ink:#10203a;--soft:#48566d;--line:#c9d1dd;--card:#fff;--go:#1d4fb8}
@media(prefers-color-scheme:dark){:root{--page:#0b1526;--ink:#f2f6fc;--soft:#a9b8ce;--line:#34486a;--card:#12203a;--go:#2c62d6}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:1.25rem;background:var(--page);color:var(--ink);font:1rem/1.5 system-ui,sans-serif}
main{width:100%;max-width:26rem;padding:1.5rem;border:1px solid var(--line);border-radius:.75rem;background:var(--card)}
h1{margin:0;font-size:1.375rem;line-height:1.25}p{margin:.625rem 0 0}.soft{color:var(--soft);font-size:.875rem}
.digits{margin:1.25rem 0;font-size:clamp(2rem,13vw,3rem);line-height:1.1;font-weight:700;letter-spacing:.08em;font-variant-numeric:tabular-nums;user-select:all}
a{display:block;margin:0 0 1rem;padding:.75rem 1rem;border-radius:.5rem;background:var(--go);color:#fff;font-weight:600;text-align:center;text-decoration:none}a:focus-visible{outline:3px solid var(--ink);outline-offset:2px}`;

/** Brings the app to the front. On Android it takes the digits along, to the app alone; the others only open. */
function appLink(req: Request, digits: string): string | null {
  const ua = req.headers.get("user-agent") ?? "";
  const site = googleConfig()?.site;
  if (/Android/.test(ua) && site) return `intent://${new URL(site).host}/login?step=app&amp;digits=${digits}#Intent;scheme=https;package=${ANDROID_APP};end`;
  return /Windows NT|Macintosh/.test(ua) ? "stormcentral://signed-in" : null;
}

/** The page in the device's browser after somebody came from one of our apps: the digits for the app, or why there are none. It runs no code. */
export function appPage(req: Request, what: { digits: string } | { problem: Problem }): Response {
  const lang = /^\s*es\b/i.test(req.headers.get("accept-language") ?? "") ? "es" : "en";
  const w = WORDS[lang];
  let main: string;
  if ("digits" in what) {
    const link = appLink(req, what.digits);
    main = `<h1>${w.title}</h1><p>${w.lead}</p><p class="digits">${what.digits.slice(0, 3)} ${what.digits.slice(3)}</p>${link ? `<a href="${link}">${w.open}</a>` : ""}<p class="soft">${w.never}</p>`;
  } else main = `<h1>${w.no}</h1><p>${what.problem in w ? w[what.problem as "late"] : w.google}</p>`;
  return new Response(
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Storm Central</title><style>${STYLE}</style></head><body><main>${main}</main></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY" } },
  );
}
