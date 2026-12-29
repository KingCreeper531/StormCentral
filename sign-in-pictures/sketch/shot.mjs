import { createRequire } from "node:module"; const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright");
const S = "."; const [, , what = "first"] = process.argv; const b = await chromium.launch({ args: ["--no-proxy-server", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
export const V = { ph: { width: 390, height: 844 }, pc: { width: 1280, height: 800 } };
async function shot(name, url, dev, theme, { h, w, lang = "en", full, before } = {}) {
  const vp = { ...V[dev], ...(h && { height: h }), ...(w && { width: w }) }; const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: dev === "ph", hasTouch: dev === "ph", colorScheme: theme, locale: lang === "es" ? "es-US" : "en-US", timezoneId: "America/Chicago", serviceWorkers: "block" });
  await ctx.addInitScript(([theme, lang]) => localStorage.setItem("stormcentral:v1", JSON.stringify({ state: { location: { lat: 35.4676, lon: -97.5164, name: "Oklahoma City, OK", source: "search" }, placeAsked: true, theme, language: lang }, version: 1 })), [theme, lang]);
  const p = await ctx.newPage(); await p.goto("http://localhost:4320" + url, { waitUntil: "load", timeout: 60000 }); await p.addStyleTag({ content: "nextjs-portal{display:none!important} *{caret-color:auto}" }); await p.waitForTimeout(url.startsWith("/sketch") ? 1800 : 8000); if (before) await before(p);
  await p.screenshot({ path: name, fullPage: !!full }); const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) console.log("WIDE", name, over); await ctx.close();
}
const run = async (jobs, n = 4) => { const q = [...jobs]; await Promise.all(Array.from({ length: n }, async () => { for (let j; (j = q.shift());) await shot(...j); })); };
if (what === "back") await run(["dark", "light"].flatMap((t) => ["ph", "pc"].map((d) => [`${S}/sk/public/sketch/back-${t}-${d}.png`, "/community", d, t])), 2);
if (what === "first") await run(["a", "b", "c"].flatMap((l) => ["ph", "pc"].flatMap((d) => ["dark", "light"].map((t) => [`${S}/pics/${l}-in-${d}-${t}.png`, `/sketch?look=${l}&theme=${t}`, d, t]))));
if (what === "all") { const { jobs } = await import("./jobs.mjs"); await run(jobs(S)); }
if (what === "now") await run([["ph","dark"],["pc","light"]].map(([d, t]) => [`${S}/pics/now-${d}-${t}.png`, "/login", d, t]));
await b.close();
