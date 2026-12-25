const { chromium } = require("playwright");
(async () => {
  const [, , name, query, w = "1280", h = "800"] = process.argv; const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const c = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1.5 }); const p = await c.newPage(); const log = new Set(), bad = new Set(); p.on("console", (m) => { if (!/GPU stall/.test(m.text())) log.add(m.text().slice(0, 160)); }); p.on("pageerror", (e) => log.add("ERR " + String(e).slice(0, 200))); p.on("response", (r) => { if (r.status() >= 400) bad.add(r.status() + " " + r.url().slice(0, 110)); });
  const t0 = Date.now(); await p.goto("http://127.0.0.1:3290/?" + query); await p.waitForFunction(() => document.title === "ready", null, { timeout: 80000 }).catch(() => log.add("not ready after 80 s")); await p.waitForTimeout(1500);
  await p.screenshot({ path: `./out-3d/pics/${name}.png`, timeout: 60000 }); console.log(name, ((Date.now() - t0) / 1000).toFixed(0) + " s", [...log].slice(0, 4).join(" || "), [...bad].slice(0, 4).join(" ")); await b.close();
})();
