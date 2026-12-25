/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports, @typescript-eslint/no-unused-expressions -- a trial, not part of the app */
// node shot.js <out.png> <query> [width] [height] [full]: a picture of the trial page, and what it cost to open.
const { chromium } = require("playwright");
(async () => {
  const [, , out, query, w = "1280", h = "800", full] = process.argv, phone = +w < 760;
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const c = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone }), p = await c.newPage(), log = new Set(), size = {};
  p.on("console", (m) => { if (!/GPU stall|WebGL/.test(m.text())) log.add(m.text().slice(0, 200)); });
  p.on("pageerror", (e) => log.add("ERR " + String(e).slice(0, 300)));
  p.on("response", async (r) => { if (r.status() >= 400 && !/\.pbf/.test(r.url())) log.add(r.status() + " " + r.url().slice(0, 120)); });
  p.on("requestfinished", async (r) => { const s = await r.sizes().catch(() => null), k = new URL(r.url()).host; if (s) size[k] = (size[k] || 0) + s.responseBodySize; });
  const t0 = Date.now();
  await p.goto("http://127.0.0.1:3291/rotation.html?shot=1&" + query);
  await p.waitForFunction(() => document.title === "ready", null, { timeout: 90000 }).catch(() => log.add("not ready after 90 s"));
  await p.waitForTimeout(1200);
  await p.screenshot({ path: out, fullPage: !!full, timeout: 60000 });
  console.log(out, ((Date.now() - t0) / 1000).toFixed(0) + " s", JSON.stringify(Object.fromEntries(Object.entries(size).map(([k, v]) => [k, Math.round(v / 1000) + " KB"]))), "wider than the screen:", await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), [...log].slice(0, 6).join(" || "));
  await b.close();
})();
