import { WIDE_PAGE } from "@/hooks/use-media-query";
import maplibre from "maplibre-gl/package.json";
import { LSR_HOURS, noaaTimesPath, pointAlertsUrl, STORM_CELLS_PATH, stormReportsPath } from "@/lib/early";
import { nationalAlertsUrl } from "@/lib/feeds/alerts";
import { packsUrl } from "@/lib/hazard-packs";
import { SHELL } from "@/lib/i18n/es/shell";
import { SLOW_AFTER_MS, SLOW_WORDS, WORDS_AFTER_MS } from "@/lib/loading-words";
import { RED_ROOM_KEY } from "@/lib/red-room";
import { withBasemapKey } from "@/lib/map/basemap-key";
import { basemapUrl, GROUNDS, mapWorkerUrl, TERRAIN_SOURCE, type BasemapId } from "@/lib/map/style";
import { tilePath } from "@/lib/own-map/cells";
import { FOR_ALL, KEY as OWN_MAP_KEY, MONTH_KEY, OWN_MAP_URL } from "@/lib/own-map/switch";
import { IS_STATIC_BUNDLE } from "@/lib/platform";
import { noaaCheckUrl, noaaLayerFor, noaaTileUrl } from "@/lib/radar/noaa";
import { MODE_IDS, MODES_WITH_ARCHIVE } from "@/modes/registry";

/** Where the national radar is the lower 48's [w, s, e, n]: other places have a mosaic of their own, or none (lib/radar/areas), which needs more than a line to find out. */
export const LOWER_48 = [-125, 24, -66, 50] as const;

/** The zoom the national radar opens at (radar/radar-map: openingZoom), also that of its tiles and of the land's. */
export const OPENING_ZOOM = 6;
/** How much of the window's height, up and down from the place, the first squares cover: under a warning's bar the place lies lower. */
const UP = 0.43;
const DOWN = 0.36;

/** The country's warnings wait this long at most for the storms' answer to begin. */
const STORMS_FIRST_MS = 1_000;

/**
 * The page is the same file for everybody: Daily's, for a town in Oklahoma. Which mode and place it's really about to
 * show stands in the address and in the settings saved on the device, so a script in the <head> looks there before the
 * first paint:
 * - `data-opening` on <html> names the mode, `--opening-place` holds the place's name. With them globals.css shows the
 *   right tab, the right name and, for the radar, a map area in the map's own colour (`--map-ground`) that says
 *   "Loading map" once it takes long (`--opening-words`), until the page has read its settings itself (app-shell).
 * - `data-pro` on <html>, on every page: Professional Mode is on, and its button gets its room in the menu before the
 *   page has read that. It moved the others under a finger on its way to them.
 * - on the other pages it keeps the room of the red warning's bar that was there a moment ago (shell/red-bar).
 * - in every mode it asks for the place's warnings: nothing may come before them, and until the page's code runs, a slow
 *   phone has been busy for a second.
 * - for the radar it asks right away for what the map needs first (lib/early hands the answers over), in place of one
 *   after the other once the page runs. The addresses have to be the very ones the app asks for: opening-boot.test.ts
 *   compares them. What's big (the country's warnings, the map's worker) waits until the radar's code is in
 *   (lib/early: askRest): on a slow line it held that code up, and with it the place's own warnings. The page's own
 *   "load" is no sign of that: it can come before the app has asked for that code. The small lists of
 *   storms and reports wait too, except where the panel they pick the first tab of is open right away, and come before
 *   the country's warnings: behind those a tornado's rotation was seconds late on the map. Asked for in one moment the
 *   server may well send the long list first, so that one waits for the storms' answer to begin, though not for long.
 *
 * - the first squares of the radar's map, its land and the newest scan, come as soon as the radar's code is in: the map asks
 *   for them only once it stands, on a slow phone one to two seconds later, and finds them there: the scan
 *   in `window.__scan`, by its address (map/opening-picture), the land in `window.__land`, by its path (own-map-protocol).
 *   Our own map's list of what it has (current.json) is asked for right away on a first visit, and noted where the map looks
 *   (own-map/tiles: month): no tile can be asked for without it.
 * - `window.__ownMap`: whether the maps are our own, so that their code comes with the open mode's (shell/mode-parts).
 * - a tap on a mode's button before the page's code runs isn't lost: it goes into the address, which the app opens, and
 *   the button lights up at once.
 *
 * It reads the same things as modes/ahead (openingMode), hooks/use-url-sync (urlLocation) and lib/i18n/lang (savedLang).
 */
export function openingBootScript(o: { ask: boolean; maptilerKey?: string; basemapKey?: string; /** Where our own map is, when there is one (lib/own-map/switch). */ ownMap?: { url: string; forAll: boolean } }): string {
  const mosaic = noaaLayerFor(null, "")!;
  const [west, south, east, north] = LOWER_48;
  const ownMap = !o.maptilerKey && o.ownMap?.url ? o.ownMap : null;
  // As own-map/switch: ownMapWanted, whose code stays out of every page this way.
  const askOwnMap =
    ownMap &&
    `var O=q.get("ownmap");if(O!=="on"&&O!=="off")try{O=localStorage.getItem(${JSON.stringify(OWN_MAP_KEY)})}catch(e){}
window.__ownMap=O!=="off"&&${ownMap.forAll};`;
  const style = (id: Exclude<BasemapId, "auto">) => withBasemapKey(basemapUrl(id, o.maptilerKey), o.basemapKey);
  const askWarnings = `
var E=window.__early={},N={headers:{Accept:"application/geo+json"},cache:"no-store"};
var r=function(v){return(Math.round(v*1000)/1000).toFixed(3)}; // lib/early: placeAlertsPath
var a=function(u,i,f){var c=new AbortController(),g=function(){return fetch(u,Object.assign({signal:c.signal},i))};E[u]={answer:f?f.then(g):g(),at:performance.now(),clock:Date.now(),stop:function(y){c.abort(y)}};E[u].answer.catch(function(){})}; // f: what it waits for
if(!q.get("at"))a(${JSON.stringify(pointAlertsUrl("@"))}.replace("@",r(w.lat)+","+r(w.lon)),N);
`;
  const ask = `
if(m!=="severe"||q.get("at"))return;
var R=s.radar||{},L=[],l=function(u){E[u]=null;L.push(u)};
var U=${JSON.stringify({ light: style("light"), dark: style("dark"), streets: style("streets") })};
var p=function(h){var l=document.createElement("link");l.rel="preconnect";l.href=h;l.crossOrigin="anonymous";document.head.appendChild(l)};
var K=${JSON.stringify(MONTH_KEY)},k,C=[],n;try{n=localStorage.getItem(K)}catch(e){}
if(window.__ownMap){p(${JSON.stringify(ownMap && new URL(ownMap.url).origin)});k=n?Promise.resolve(n):fetch(${JSON.stringify(`${ownMap?.url}/current.json`)}).then(function(r){return r.ok?r.text():""}).then(function(t){try{if(t&&!localStorage.getItem(K))localStorage.setItem(K,t)}catch(e){}return t});C.push(k.then(function(t){t=JSON.parse(t).month;return function(x,y){var a=${JSON.stringify(tilePath("@M", OPENING_ZOOM, "@X" as unknown as number, "@Y" as unknown as number))}.replace("@M",t).replace("@X",x).replace("@Y",y);(window.__land=window.__land||{})[a]=fetch(${JSON.stringify(`${ownMap?.url}/`)}+a,{priority:"low"}).then(function(r){return r.ok?r.arrayBuffer():null}).catch(function(){return null})}}).catch(function(){}))}else{p("https://tiles.basemaps.cartocdn.com");a(U[b])} // our own map's style is in the app
if(S.hillshade>0)p(${JSON.stringify(new URL(TERRAIN_SOURCE.tiles[0]).origin)});
if(R.showWarnings!==false)a(${JSON.stringify(nationalAlertsUrl())},N);
var o=matchMedia(${JSON.stringify(WIDE_PAGE)}).matches?function(u){a(u,{priority:"low"})}:l; // which tab the panel opens on: it's open from the start on a wide screen (hooks/use-media-query: useIsDesktop)
if(R.showCells!==false||R.showTvs!==false)o(${JSON.stringify(STORM_CELLS_PATH)});o(${JSON.stringify(stormReportsPath(LSR_HOURS))});
var W=${JSON.stringify(mapWorkerUrl(maplibre.version))},H=${JSON.stringify(packsUrl("nws"))};L.push(W);
if(R.showWarnings!==false&&(!Array.isArray(R.alertKinds)||R.alertKinds.length))l(H);
window.__earlyRest=function(){
window.__openingTiles();
L.forEach(function(u){if(u===W)fetch(u,{priority:"low"}).catch(function(){}); // for the browser's cache
else if(u in E){ // not what the app has asked for by now
var c=u===H&&E[${JSON.stringify(STORM_CELLS_PATH)}];
a(u,{},c&&Promise.race([c.answer.catch(function(){}),new Promise(function(k){setTimeout(k,${STORMS_FIRST_MS})})]));
}});
};
if(R.source!=="site"&&w.lon>${west}&&w.lon<${east}&&w.lat>${south}&&w.lat<${north}){a(${JSON.stringify(noaaCheckUrl())},{mode:"cors",credentials:"omit"});var g=navigator.deviceMemory,h=R.history==="4h"?250:R.history==="2h"?130:Math.min(R.frames||12,!g?15:g<=2?8:g<=4?12:20)*6+15;var u=${JSON.stringify(noaaTimesPath(mosaic, 0))}.replace(/0$/,Math.min(240,h));a(u);
C.push(Promise.all([E[u].answer.then(function(r){return r.clone().json()}),E[${JSON.stringify(noaaCheckUrl())}].answer]).then(function(A){if(!A[1].ok)return;var t=encodeURIComponent(A[0].times.slice(-1)[0]);return function(x,y){
var P=Math.PI*6378137,f=function(v){return v*(2*P/256/Z)-P},i=new Image(),b;i.crossOrigin="anonymous";b=${JSON.stringify(noaaTileUrl(mosaic, "@T").replace(/format=[^&]*/, /format=[^&]*/.exec(noaaCheckUrl())![0]).replace("%40T", "@T"))}.replace("@T",t).replace("{bbox-epsg-3857}",[f(x*256),f((Z-y-1)*256),f((x+1)*256),f((Z-y)*256)].join(","));i.src=b;(window.__scan=window.__scan||{})[b]=i}}).catch(function(){}))}
var Z=${2 ** OPENING_ZOOM};
window.__openingTiles=function(){ // the squares of 512 px around the place
if(R.source==="site"||R.satelliteMap)return;
var X=(w.lon+180)/360*Z,Y=(1-Math.asinh(Math.tan(w.lat*Math.PI/180))/Math.PI)/2*Z,h=innerWidth/1024,v=innerHeight/512;
C.forEach(function(c){c.then(function(g){if(g)for(var y=Math.floor(Y-v*${UP});y<=Y+v*${DOWN};y++)for(var x=Math.floor(X-h);x<=X+h;x++)g(x,y)}).catch(function(){})})}`;
  return `(function(){try{
var J=function(k){try{return JSON.parse(localStorage.getItem(k)||"{}").state||{}}catch(e){return{}}};
var d=document.documentElement,q=new URLSearchParams(location.search),s=J("stormcentral:v1");
if(s.professional===true)d.dataset.pro="";
if(location.pathname!=="/"){
var e=JSON.parse(localStorage.getItem(${JSON.stringify(RED_ROOM_KEY)})||"null"),h=s.location;
if(e&&h&&e.until>Date.now()&&e.lat===h.lat&&e.lon===h.lon&&e.wide===innerWidth)d.style.setProperty("--red-h",e.px+"px");
return}
var M=${JSON.stringify(MODE_IDS)},m=q.get("mode");
if(M.indexOf(m)<0)m=M.indexOf(s.mode)<0?"daily":s.mode;
if(m==="professional"&&s.professional!==true)m="severe";
d.dataset.opening=m;
var w=s.location||{lat:35.2226,lon:-97.4395,name:"Norman, OK"},x=q.get("lat")?+q.get("lat"):NaN,y=q.get("lon")?+q.get("lon"):NaN;
if(Math.abs(x)<=90&&Math.abs(y)<=180&&(x.toFixed(4)!==w.lat.toFixed(4)||y.toFixed(4)!==w.lon.toFixed(4)))w={lat:x,lon:y,name:(q.get("name")||"").replace(/^My location$/,"").slice(0,80)||x.toFixed(2)+", "+y.toFixed(2)};
if(w.name==="My location")w.name=" "; // its words come with the language
d.style.setProperty("--opening-place",JSON.stringify(w.name||" "));d.style.setProperty("--opening-letters",(Math.max(1,(w.name||"").length)*.56).toFixed(2));
${askOwnMap || ""}
${o.ask ? askWarnings : ""}
var S=J("stormcentral:map-style:v1").style||{},G=${JSON.stringify(GROUNDS)},b=G[S.basemap]?S.basemap:d.dataset.theme==="light"?"light":"dark";
var v=navigator,I=/^(en|es)([-_]|$)/i,c=s.language==="en"||s.language==="es"?s.language:((v.languages&&v.languages.length?v.languages:[v.language]).filter(function(x){return I.test(x)})[0]||"en").slice(0,2).toLowerCase();
var X=function(m){if(m!=="severe"&&m!=="professional")return;d.style.setProperty("--map-ground",S.land||G[b]);
d.style.setProperty("--opening-words",JSON.stringify(c==="es"?${JSON.stringify(SHELL["Loading map"])}:"Loading map"));d.style.setProperty("--opening-slow",JSON.stringify(c==="es"?${JSON.stringify(SHELL[SLOW_WORDS])}:${JSON.stringify(SLOW_WORDS)}));d.style.setProperty("--opening-words-in",Math.max(0,Math.round(${WORDS_AFTER_MS}-performance.now()))+"ms");d.style.setProperty("--opening-slow-in",Math.round(${WORDS_AFTER_MS + SLOW_AFTER_MS}-performance.now())+"ms")};
X(m);
document.addEventListener("click",function(e){var c=d.dataset.opening&&e.target.closest("[data-mode]"),n=c&&c.dataset.mode;if(!n||M.indexOf(n)<0)return;
q.set("mode",n);if(${JSON.stringify([...MODES_WITH_ARCHIVE])}.indexOf(n)<0)q.delete("at");history.replaceState(history.state,"","?"+q+location.hash);d.dataset.opening=n;X(n)},true); // nobody else listens yet: the app reads the address when it does
${o.ask ? ask : ""}
}catch(e){}})();`.replace(/ \/\/ .*$/gm, ""); // The notes above are for whoever reads this file, not for every visitor.
}

export const OPENING_BOOT_SCRIPT = openingBootScript({ ask: !IS_STATIC_BUNDLE, maptilerKey: process.env.NEXT_PUBLIC_MAPTILER_KEY, basemapKey: process.env.NEXT_PUBLIC_CARTO_KEY, ownMap: { url: OWN_MAP_URL, forAll: FOR_ALL } });
