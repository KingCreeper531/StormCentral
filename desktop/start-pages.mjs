// @ts-check
/** What the window shows before the app is there, and when it can't be loaded. These pages may not load anything. */

/** The app's dark frame colour (FRAME_COLOR in src/lib/theme.ts): the window while the page loads, and these pages. */
export const FRAME = "#101c34";

/** branding/icon-small.svg on its rounded tile; inline, because these pages may not load anything. */
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-512 -512 1024 1024" width="56" height="56"><defs><linearGradient id="upper" gradientUnits="userSpaceOnUse" x1="-385" y1="-585" x2="385" y2="585"><stop stop-color="#3b78ec"/><stop offset="1" stop-color="#1f53c6"/></linearGradient><linearGradient id="lower" gradientUnits="userSpaceOnUse" x1="-385" y1="-585" x2="385" y2="585"><stop stop-color="#285ece"/><stop offset="1" stop-color="#1e50b5"/></linearGradient><clipPath id="tile"><path transform="translate(-512 -512)" d="M368.64 0L655.36 0C784.396 0 848.914 0 898.199 25.112A230.4 230.4 0 0 1 998.888 125.801C1024 175.086 1024 239.604 1024 368.64L1024 655.36C1024 784.396 1024 848.914 998.888 898.199A230.4 230.4 0 0 1 898.199 998.888C848.914 1024 784.396 1024 655.36 1024L368.64 1024C239.604 1024 175.086 1024 125.801 998.888A230.4 230.4 0 0 1 25.112 898.199C0 848.914 0 784.396 0 655.36L0 368.64C0 239.604 0 175.086 25.112 125.801A230.4 230.4 0 0 1 125.801 25.112C175.086 0 239.604 0 368.64 0Z"/></clipPath></defs><g clip-path="url(#tile)"><rect x="-512" y="-512" width="1024" height="1024" fill="url(#lower)"/><path fill="url(#upper)" d="M-865 -213C-817 -33 -727 105 -627 200C-527 294 -418 347 -318 368A348 348 0 0 0 -196.1 294.9A420 420 0 1 1 318 -368C418 -347 527 -294 627 -200C727 -105 817 33 865 213V-900H-900Z"/><path fill="#133072" d="M318 -368A420 420 0 1 0 -196.1 294.9A348 348 0 0 1 -318 368A420 420 0 1 0 196.1 -294.9A348 348 0 0 1 318 -368Z"/><path fill="#07122e" d="M189.3 -364.1A346.2 346.2 0 0 0 -142.8 241.6L-189.3 364.1A346.2 346.2 0 0 0 142.8 -241.6Z"/><path fill="#ffdd3d" stroke="#ffdd3d" stroke-width="28" stroke-linejoin="bevel" d="M318 -368A534 534 0 0 0 -252 50H-48A446 446 0 0 1 -318 368A534 534 0 0 0 252 -50H48A446 446 0 0 1 318 -368Z"/></g></svg>`;

/** @param {string} body @param {"en" | "es"} [lang] */
const page = (body, lang = "en") =>
  "data:text/html;charset=utf-8," +
  encodeURIComponent(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>Storm Central</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>html,body{height:100%;margin:0;background:${FRAME};color:#b1bed5;font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
main{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;padding:0 24px}
h1{margin:0;font-size:15px;font-weight:600;color:#fff}p{margin:0;max-width:420px}
a{display:inline-block;margin-top:6px;padding:7px 14px;border:1px solid #2b3c5e;border-radius:6px;background:#1d2d4e;color:#fff;text-decoration:none}
a:hover{background:#2b3c5e}a.primary{margin-top:0;border-color:#fff;background:#fff;color:#101c34}</style></head><body><main>${ICON}${body}</main></body></html>`);

export const SPLASH = page(`<p>Starting Storm Central…</p>`);

const WORDS = {
  en: {
    title: "Can't reach Storm Central",
    now: "There may be a warning you can't see here. Use weather.gov, a weather radio or local TV.",
    nws: "Warnings on weather.gov",
    check: "Check your internet connection.",
    again: "Try again",
  },
  es: {
    title: "No se puede conectar con Storm Central",
    now: "Puede haber un aviso que aquí no se ve. Consulta weather.gov, una radio meteorológica o la televisión local.",
    nws: "Avisos en weather.gov",
    check: "Revisa tu conexión a internet.",
    again: "Reintentar",
  },
};

/**
 * In place of the app when it can't be loaded. The weather service's warnings come first, as on the website's page for
 * that (public/offline.html); the link opens in the browser. The place isn't known here, so it's the whole country's page.
 * @param {string} url @param {string} reason @param {string} [language] the system's ("es-MX")
 */
export function offlinePage(url, reason, language = "en") {
  const lang = /^es\b/i.test(language) ? "es" : "en";
  const w = WORDS[lang];
  return page(
    `<h1>${w.title}</h1><p>${w.now}</p><a class="primary" href="https://www.weather.gov/alerts">${w.nws}</a><p>${w.check} (${reason.replace(/[<>&"]/g, "")})</p><a href="${encodeURI(url)}">${w.again}</a>`,
    lang,
  );
}
