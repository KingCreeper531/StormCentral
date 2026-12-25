/**
 * What a first visit gets while our server is away: Cloudflare still hands out its copy of the page, but not the page's
 * code, so there would be bare text, and no word that something is wrong or that a warning may be out. Whoever has been
 * here before gets the app their browser has kept (public/sw.js) and never sees this.
 *
 * In the page itself, as nothing else comes then. Only a file of the app's code that has FAILED sets it off: without one
 * of them the app can't start any more. However long a slow phone or line takes, it does nothing.
 * - The home page asks our server, at once and now and then. If it's well, the page loads again, from an address of its
 *   own (lib/version-param), past Cloudflare's copy, which may name files that are gone. Twice in a tab at most, until
 *   the app has started, and once where that can't be noted: a file that's blocked for good would go on for ever. The second time it isn't done at once: a short trouble has to pass.
 * - Until then, and after that, it says so, with a link to try again.
 * - Any other page is only told of at its top: many can be read without the app, and nothing moves by itself there.
 */
import { VERSION_PARAM } from "./version-param";

/** Our server gets this long to answer before anything is said. */
const WAIT_MS = 3_000;
const ASK_MS = 30_000;
const LOADS = 2;
/** How often this tab has loaded the page again. */
export const LOADED = "stormcentral:again";

/** The words, the name of our own page with the official warnings (src/lifeboat), and the link. */
export const NOT_STARTED = {
  en: ["Storm Central can't load right now. A warning may be out:", "Official warnings", "Try again"],
  es: ["Storm Central no puede cargar ahora. Puede haber un aviso vigente:", "Avisos oficiales", "Intentar de nuevo"],
};

/** Its size counts: it's in every page, for something that hardly ever happens. */
export const NOT_STARTED_SCRIPT = `(function(d,l,k,o,w,b,n,h,s){function v(){s=new URL(l);s.searchParams.set("${VERSION_PARAM}",Date.now());return s}
function a(){fetch("/api/health").then(function(r){if(!r.ok||!h)return;h=clearInterval(h);try{s=+sessionStorage[k]||0;sessionStorage[k]=s+1}catch(e){s=w?${LOADS}:0}s<${LOADS}&&l.replace(v())}).catch(Date)}
addEventListener("error",function(e){if(n||!/_next.*\\.js/.test(e.target.src))return;n=setTimeout(function(){b=d.createElement("div");b.role="alert";b.style="position:"+(o?"fixed;inset:0":"relative")+";z-index:99;padding:2em;background:canvas;color:canvastext;font:20px/2 system-ui";e=/^es/.test(b.lang=navigator.language)?${JSON.stringify(NOT_STARTED.es)}:${JSON.stringify(NOT_STARTED.en)};b.innerHTML=e[0]+"<p><a href=//www.stormcentralwx.com/lifeboat><u>"+e[1]+"</u></a><p><a href=//weather.gov><u>weather.gov</u></a><p><a><u>"+e[2];b.lastChild.lastChild.href=v();d.body.before(b)},${WAIT_MS});if(o){h=setInterval(a,${ASK_MS});w||a()}},!0);
__started=function(){clearTimeout(n);h=clearInterval(h);n=1;b=b&&b.remove();try{delete sessionStorage[k]}catch(e){}}})(document,location,"${LOADED}",location.pathname=="/",/[?&]${VERSION_PARAM}=/.test(location))`;

declare global {
  interface Window {
    /** The app has started: what says that it can't goes, and doesn't come any more. */
    __started?: () => void;
  }
}
