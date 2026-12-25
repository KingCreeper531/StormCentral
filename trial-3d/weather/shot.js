// node shot.js OUT_DIR name "query" [width height scale] …more triples as name=query. All in one browser, three pages at once.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { chromium } = require("playwright");
(async () => {
  const [, , out, w, h, scale, ...jobs] = process.argv;
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const one = async () => {
    for (let job; (job = jobs.shift()); ) {
      const [name, query] = [job.slice(0, job.indexOf("=")), job.slice(job.indexOf("=") + 1)];
      const p = await (await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +scale })).newPage();
      const log = new Set();
      p.on("console", (m) => !/GPU stall|swiftshader/i.test(m.text()) && log.add(m.text().slice(0, 300)));
      p.on("pageerror", (e) => log.add("ERR " + String(e).slice(0, 300)));
      p.on("response", (r) => r.status() >= 400 && log.add(r.status() + " " + r.url().slice(0, 100)));
      const t0 = Date.now();
      await p.goto("http://127.0.0.1:3291/?" + query);
      await p.waitForFunction(() => document.title === "ready", null, { timeout: 50000 }).catch(() => log.add("not ready after 50 s"));
      await p.waitForTimeout(1500);
      await p.screenshot({ path: `${out}/${name}.png`, timeout: 40000 }).catch((e) => log.add(String(e).slice(0, 100)));
      console.log(name, ((Date.now() - t0) / 1000).toFixed(0) + " s", JSON.stringify(await p.evaluate(() => ({ ...city3d.stats(), drops: dropStats()?.drops })).catch(() => 0)), [...log].slice(0, 5).join(" || "));
      await p.context().close();
    }
  };
  await Promise.all([one(), one(), one()]);
  await b.close();
})();
