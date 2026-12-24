const { chromium } = require("playwright");
const URL0 = "http://localhost:3100";
const norman = { name: "Norman, Oklahoma", lat: 35.2226, lon: -97.4395, source: "search" };
const cap = (event, over = {}) => ({ id: "urn:oid:" + event + (over.n ?? ""), type: "Feature", geometry: null, properties: { id: "urn:oid:" + event + (over.n ?? ""), "@type": "wx:Alert", areaDesc: "Cleveland, OK", geocode: { UGC: ["OKC027"] }, references: [], sent: new Date().toISOString(), effective: new Date().toISOString(), onset: new Date().toISOString(), expires: new Date(Date.now() + 45 * 6e4).toISOString(), ends: new Date(Date.now() + 45 * 6e4).toISOString(), status: "Actual", messageType: "Alert", category: "Met", severity: "Extreme", certainty: "Observed", urgency: "Immediate", event, senderName: "NWS Norman OK", headline: `${event} issued`, description: "HAZARD...Tornado.", instruction: "TAKE COVER NOW! Move to a basement.", parameters: {} , ...over } });
/** state.alerts(lat, lon) gives the list; state.down: no answer at all. */
async function open(browser, state, { lang = "en", viewport = { width: 390, height: 844 }, scale = 2, path = "/alerts", places = [], font = 0, settings, clock = false, theme = "dark", location = norman } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, serviceWorkers: "block", locale: lang === "es" ? "es-US" : "en-US", timezoneId: "America/Chicago", hasTouch: viewport.width < 700, isMobile: viewport.width < 700 });
  if (clock) await ctx.clock.install();
  await ctx.addInitScript(({ location, lang, places, theme, settings }) => {
    if (localStorage.getItem("seeded")) return;
    localStorage.setItem("seeded", "1");
    localStorage.setItem("stormcentral:v1", JSON.stringify({ state: { location, placeAsked: true, language: lang, theme, mode: "daily", ...(location.source === "gps" && { followLocation: true }) }, version: 1 }));
    localStorage.setItem("stormcentral:alerts:v1", JSON.stringify({ state: { places, rules: [], ...(settings && { settings }) }, version: 1 }));
  }, { location, lang, places, theme, settings });
  const page = await ctx.newPage(); page.setDefaultTimeout(9000);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  state.asked = 0;
  const answer = (route) => {
    const u = new URL(route.request().url());
    if (!/alerts/.test(u.pathname) || u.searchParams.get("scope") === "national" ) return route.continue();
    if (state.down) return route.abort("internetdisconnected");
    state.asked++;
    const [lat, lon] = u.searchParams.get("point") ? u.searchParams.get("point").split(",").map(Number) : [Number(u.searchParams.get("lat")), Number(u.searchParams.get("lon"))];
    if (u.hostname === "localhost") return state.partial ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ alerts: (typeof state.partial === "function" ? state.partial(lat, lon) : []), updated: new Date().toISOString(), partial: true }) }) : state.old ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ alerts: [], updated: new Date().toISOString(), old: state.old }) }) : route.abort("failed");
    if (lon > 0) return route.fulfill({ status: 400, headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: "{}" });
    if (state.old || state.partial) return route.abort("failed");
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "*", "last-modified": new Date().toUTCString() }, contentType: "application/geo+json", body: JSON.stringify({ type: "FeatureCollection", updated: new Date().toISOString(), features: state.alerts ? state.alerts(lat, lon) : [] }) });
  };
  await ctx.route("https://api.weather.gov/alerts**", answer);
  await ctx.route("**/api/alerts**", answer);
  if (font) await (await ctx.newCDPSession(page)).send("Page.setFontSizes", { fontSizes: { standard: font, fixed: font } });
  await page.goto(URL0 + path, { waitUntil: "domcontentloaded" });
  return { ctx, page };
}
const names = { en: { open: "Practice a tornado warning", start: "Start the practice", safe: "I'm in my safe place", stop: "Stop", full: "Full, 15 minutes", quiet: "Quiet version" }, es: { open: "Hacer un simulacro de tornado", start: "Empezar el simulacro", safe: "Estoy en mi lugar seguro", stop: "Detener", full: "Completo, 15 minutos", quiet: "Versión tranquila" } };
const launch = () => chromium.launch({ args: ["--enable-unsafe-swiftshader"], ...(process.env.HTTPS_PROXY && { proxy: { server: process.env.HTTPS_PROXY, bypass: "localhost" } }) });
/** An alert as our own server gives it out. */
const own = (event, n, rank, tags = []) => ({ id: "urn:oid:" + event + n, event, headline: event, severity: "Extreme", urgency: "Immediate", certainty: "Observed", sent: new Date().toISOString(), effective: new Date().toISOString(), expires: new Date(Date.now() + 45 * 6e4).toISOString(), ends: new Date(Date.now() + 45 * 6e4).toISOString(), areaDesc: "", sender: "NWS Norman OK", description: "", instruction: null, hazards: {}, tags, color: "#f00", rank, motion: null, geometry: null, source: "nws", category: "warning" });
module.exports = { own, launch, open, cap, names, norman, URL0 };
