// node frames.js "query" [runs]: how long a picture of the turning map takes on a phone's screen with the processor slowed 4x.
// Drawn by software here (no graphics chip), so only the difference between the variants counts, not the frames a phone would get.
// `script`: our own and MapLibre's code; `all`: until the picture is done. The variants take turns, so a busy machine hits all alike.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { chromium } = require("playwright");
(async () => {
  const base = process.argv[2]; const rounds = +(process.argv[3] ?? 4); const slow = +(process.argv[4] ?? 4);
  const VARIANTS = { "flat map, no buildings": "off=light,city", "3D as in the trial": "off=light", "morning sun, shadows": "still=0&at=2026-12-21T15:30Z", "night, windows": "still=0&at=2026-12-22T01:00Z", "night, only when still": "at=2026-12-22T01:00Z", "shadows only when still": "at=2026-12-21T15:30Z", "snow, drops": "at=2026-12-17T13:55Z&radar=snow-day" };
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const pages = {};
  await Promise.all(Object.entries(VARIANTS).map(async ([name, v]) => {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5 }); const p = await c.newPage(); p.on("pageerror", (e) => console.log("ERR", name, String(e)));
    await p.goto(`http://127.0.0.1:3291/?keep=0&rules=0&${base}&${v}`); await p.waitForFunction(() => document.title === "ready", null, { timeout: 60000 }); pages[name] = { p, cdp: await c.newCDPSession(p), js: [], all: [] }; }));
  const stats = await pages["morning sun, shadows"].p.evaluate(() => city3d.stats()); console.log("in view", JSON.stringify(stats));
  for (let r = 0; r < rounds; r++) for (const o of Object.values(pages)) {
    await o.p.bringToFront(); await o.cdp.send("Emulation.setCPUThrottlingRate", { rate: slow });
    const got = await o.p.evaluate(() => { const gl = map.painter.context.gl, px = new Uint8Array(4), js = [], all = []; const b0 = map.getBearing();
      for (let i = 0; i < 14; i++) { map.jumpTo({ bearing: b0 + i * 0.7 }); map.isMoving = () => true;  const t = performance.now(); map.redraw(); const u = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const v = performance.now(); if (i > 3) { js.push(u - t); all.push(v - t); } } map.jumpTo({ bearing: b0 }); return { js, all }; });
    await o.cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 }); o.js.push(...got.js); o.all.push(...got.all); }
  const q = (a, k) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * k)].toFixed(1);
  for (const [name, o] of Object.entries(pages)) console.log(name.padEnd(26), "script", q(o.js, 0.5), `(${q(o.js, 0.1)}-${q(o.js, 0.9)})`, "| all", q(o.all, 0.5), `(${q(o.all, 0.1)}-${q(o.all, 0.9)}) ms`);
  const s = pages["snow, drops"]; await s.p.bringToFront(); await s.cdp.send("Emulation.setCPUThrottlingRate", { rate: slow }); await s.p.waitForTimeout(3000); const d = await s.p.evaluate(() => dropStats()); console.log("drops canvas", d.drops, "drops, a picture", q(d.ms.slice(-60), 0.5), `(-${q(d.ms.slice(-60), 0.9)}) ms, 30 a second`);
  await b.close();
})();
