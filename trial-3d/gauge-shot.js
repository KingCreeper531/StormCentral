// Pictures of the gauge post: node trial-3d/gauge-shot.js <name> <query> [width] [height] [text size in px]
const { chromium } = require("playwright");
(async () => {
  const [, , name, query, w = "1280", h = "800", px = "16"] = process.argv;
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", ...(process.env.NO3D ? ["--disable-gpu", "--disable-3d-apis"] : [])] });
  const p = await (await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1.5, reducedMotion: "reduce" })).newPage();
  const log = new Set();
  p.on("console", (m) => !/GPU stall/.test(m.text()) && log.add(m.text().slice(0, 160)));
  p.on("pageerror", (e) => log.add("ERR " + String(e).slice(0, 200)));
  const s = await p.context().newCDPSession(p);
  await s.send("Page.enable");
  await s.send("Page.setFontSizes", { fontSizes: { standard: +px } });
  await p.goto("http://127.0.0.1:3290/gauge.html?" + query);
  await p.waitForFunction(() => document.title === "ready", null, { timeout: 80000 }).catch(() => log.add("not ready after 80 s"));
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `out-3d/pics/${name}.png`, timeout: 60000 });
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(name, wide > 0 ? `${wide} px too wide` : "fits", [...log].slice(0, 4).join(" || "));
  if (process.env.TEXT) console.log(await p.innerText("body"));
  await b.close();
})();
