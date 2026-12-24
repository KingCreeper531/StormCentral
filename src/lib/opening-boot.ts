import { pointAlertsUrl } from "@/lib/feeds/alerts";
import { IS_STATIC_BUNDLE } from "@/lib/platform";

/**
 * A script in the <head> of the home page asks for the place's warnings before anything of the app has run (lib/early
 * hands the answer over). The app itself gets to it late, most of all on a return visit: its code is all there then, and
 * running the map's and drawing the map keep a phone busy for more than a second.
 *
 * The address has to be the very one the app asks for: opening-boot.test.ts compares them. The place is the address's,
 * else the saved one, as in hooks/use-url-sync (urlLocation).
 */
export function openingBootScript({ ask }: { ask: boolean }): string {
  if (!ask) return "";
  return `(function(){try{
var q=new URLSearchParams(location.search);if(location.pathname!=="/"||q.get("at"))return;
var w;try{w=JSON.parse(localStorage.getItem("stormcentral:v1")||"{}").state.location}catch(e){}
w=w||{lat:35.2226,lon:-97.4395};
var x=q.get("lat")?+q.get("lat"):NaN,y=q.get("lon")?+q.get("lon"):NaN;
if(Math.abs(x)<=90&&Math.abs(y)<=180&&(x.toFixed(4)!==w.lat.toFixed(4)||y.toFixed(4)!==w.lon.toFixed(4)))w={lat:x,lon:y};
var r=function(v){return(Math.round(v*1000)/1000).toFixed(3)};
var u=${JSON.stringify(pointAlertsUrl("@"))}.replace("@",r(w.lat)+","+r(w.lon));
var a=fetch(u,{headers:{Accept:"application/geo+json"},cache:"no-store"});a.catch(function(){});
window.__early={};window.__early[u]={answer:a,at:performance.now()};
}catch(e){}})();`;
}

export const OPENING_BOOT_SCRIPT = openingBootScript({ ask: !IS_STATIC_BUNDLE });
