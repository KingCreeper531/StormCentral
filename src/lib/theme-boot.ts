/** What sets the theme before the page paints: written into the page by our server, so no page's own code has it. */
import { LIGHT_ABOVE } from "./sun-theme";
import { LOOK_KEY } from "./addons/look-key";
import { TEXT_SIZE_KEY } from "./text-size";
import { type Theme, SOFT_INK } from "./theme";

/**
 * The built-in frame (`--color-frame` in globals.css): the browser's bar colour
 * before the page runs, and the app windows' background while they load.
 */
export const FRAME_COLOR: Record<Theme, string> = { dark: "#101c34", light: "#12213c" };
/**
 * sunTheme() again, small enough to run before the page paints: the same
 * formulas as lib/astro (core.ts sunCoords and altitude) in one function of
 * the time and the place. lib/theme.test.ts holds the two together.
 */
const SUN_IS_UP = `function(ms,lat,lon){var r=Math.PI/180,s=Math.sin,c=Math.cos,d=ms/864e5-10957.5,o=r*23.4397,m=r*(357.5291+.98560028*d),l=m+r*(1.9148*s(m)+.02*s(2*m)+.0003*s(3*m)+102.9372)+Math.PI,e=Math.asin(s(o)*s(l)),h=r*(280.16+360.9856235*d+lon)-Math.atan2(s(l)*c(o),c(l));return Math.asin(s(r*lat)*s(e)+c(r*lat)*c(e)*c(h))>${LIGHT_ABOVE}*r}`;
/** Where the app opens before a place was ever picked (store/app-store DEFAULT_LOCATION). */
const FIRST_PLACE = "{lat:35.2226,lon:-97.4395}";
/** paletteOf() for the boot script. lib/theme.test.ts holds the two together. */
const PALETTE = `function(s,i,l){function f(x){x=x.slice(1);if(x.length<5)x=x.replace(/./g,"$&$&");x=parseInt(x.slice(0,6),16);return(x>>16)*3+(x>>8&255)*6+(x&255)}s=s?f(s):l?2550:0;i=i?f(i):l?0:2550;return s<=i?"dark":i>${SOFT_INK}?"soft":"light"}`;
/** How much of a "soft" text colour the frame keeps, the rest is black: as in globals.css. */
const SOFT_FRAME = "45%";
/**
 * Runs in <head> before the page paints, so a light-mode user never sees a
 * dark flash. Reads the persisted app store directly (key `stormcentral:v1`)
 * and any custom theme from the add-ons store (`stormcentral:addons:v1`);
 * only hex colours are applied, matching lib/addons/manifest. `data-custom`
 * (see markPalette) goes on here too, so an add-on's frame is right from
 * the first paint, and the browser's bar gets its colour: a dark palette's
 * surface-1, a light one's ink, as in globals.css. A theme that follows
 * the sun gets it from the saved place, or the one in the address, with no
 * network. Gradients and the like are kept ready under LOOK_KEY by the add-ons' store. The script stays on `window` for restoreBootTheme().
 *
 * Before it the letters' size (lib/text-size): here it costs no page any code, and nothing is drawn in another size first.
 */
export const THEME_BOOT_SCRIPT = `try{var z=localStorage.getItem("${TEXT_SIZE_KEY}");if(z)document.documentElement.dataset.text=z}catch(e){}(window.__stormTheme=function(){try{var s=JSON.parse(localStorage.getItem("stormcentral:v1")||"{}").state||{};var p=s.theme;var t=p==="light"||p==="dark"?p:(window.matchMedia&&matchMedia("(prefers-color-scheme: light)").matches?"light":"dark");var r=document.documentElement;var a=(JSON.parse(localStorage.getItem("stormcentral:addons:v1")||"{}").state)||{};var c=null,b=null,y;(a.themes||[]).forEach(function(x){if(x&&x.id===a.activeTheme)c=x});if(c&&c.colors){t=c.base==="light"?"light":"dark";if(c.followSun||c.base==="auto"){var w=s.location||${FIRST_PLACE},q=/[?&]lat=(-?[\\d.]+)&lon=(-?[\\d.]+)/.exec((window.location||{}).search||"");t=(${SUN_IS_UP})(Date.now(),q?+q[1]:w.lat,q?+q[2]:w.lon)?"light":"dark"}if(t==="dark"&&c.night&&c.night.colors)c.colors=c.night.colors;var h=/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;for(var k in c.colors){if(/^[a-z0-9-]+$/.test(k)&&h.test(c.colors[k])){r.style.setProperty("--color-"+k,c.colors[k]);y=1}}if(y){var g=function(n){return h.test(c.colors[n])?c.colors[n]:null};y=r.dataset.custom=(${PALETTE})(g("surface-1"),g("ink"),t==="light");b=g(y==="dark"?"surface-1":"ink");if(y==="soft")b="color-mix(in srgb, "+b+" ${SOFT_FRAME}, #000000)"}if(h.test(c.colors["surface-1"]))r.style.setProperty("--overlay-bg","color-mix(in srgb, "+c.colors["surface-1"]+" 93%, transparent)");if(c.sky==="vivid")r.dataset.sky="vivid";if(c.font==="dot"||c.font==="humanist")r.dataset.font=c.font;if(c.icons==="dot")r.dataset.icons="dot";if(c.corners==="pill")r.dataset.corners="pill";try{var L=(JSON.parse(localStorage.getItem("${LOOK_KEY}")||"0")||{})[c.id];if(L=L&&L[t]){for(var n in L.vars)if(/^--t-[a-z-]+$/.test(n))r.style.setProperty(n,L.vars[n]);if(L.parts)r.dataset.parts=L.parts}}catch(e){}}r.dataset.theme=t;r.style.colorScheme=t;document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute("content",b||(t==="light"?"${FRAME_COLOR.light}":"${FRAME_COLOR.dark}"))});}catch(e){}})();`;
