/**
 * What a first visit gets while our server is away: Cloudflare still hands out its copy of the page, but not the page's
 * code, so there would be bare text, and no word that something is wrong or that a warning may be out. Whoever has been
 * here before gets the app their browser has kept (public/sw.js) and never sees this.
 *
 * In the page itself, as nothing else comes then. Only a file of the app's code that has FAILED brings it up: without one
 * of them the app can't start any more. However long a slow phone or line takes, it says nothing. Now and then it asks
 * our server, and loads the page again once that answers: from an address of its own (lib/version-param), past
 * Cloudflare's copy, which may name files that are gone.
 */
import { VERSION_PARAM } from "./version-param";

/** The page's other files may be about to fail too, or the app to start after all. */
const WAIT_MS = 3_000;
const ASK_MS = 30_000;

/** The words, and the name of our own page with the official warnings (src/lifeboat). */
export const NOT_STARTED = {
  en: ["Storm Central can't load right now and keeps trying. A warning may be out:", "Official warnings"],
  es: ["Storm Central no puede cargar ahora y lo sigue intentando. Puede haber un aviso vigente:", "Avisos oficiales"],
};

/** Its size counts: it's in every page, for something that hardly ever happens. */
export const NOT_STARTED_SCRIPT = `(function(d,b,n){addEventListener("error",function(e){e=e.target;n||!/_next.*js/.test(e.src)||(n=setTimeout(function(){b=d.createElement("div");b.role="alert";b.style="position:fixed;inset:0;z-index:99;padding:2em;background:canvas;color:canvastext;font:20px system-ui";e=/^es/.test(b.lang=navigator.language)?${JSON.stringify(NOT_STARTED.es)}:${JSON.stringify(NOT_STARTED.en)};b.innerHTML=e[0]+"<p><a href=//www.stormcentralwx.com/lifeboat><u>"+e[1]+"</u></a><p><a href=//weather.gov><u>weather.gov";d.documentElement.append(b);n=setInterval(function(){fetch("/api/health").then(function(r){if(r.ok&&b)location.search+="&${VERSION_PARAM}="+Date.now()},Date)},${ASK_MS})},${WAIT_MS}))},!0);__started=function(){clearTimeout(n);n=1;b=b&&b.remove()}})(document)`;

declare global {
  interface Window {
    /** The app has started: what says that it can't goes, and doesn't come any more. */
    __started?: () => void;
  }
}
