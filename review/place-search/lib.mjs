import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module";
import { find } from "./places.mjs";
const W = "/tmp/claude-0/s/321482972071/scratchpad/wt/pressed", D = import.meta.dirname;
export const { chromium } = createRequire(W + "/package.json")("playwright-core");
export const net = { delay: 150, fail: false };
export async function serve() {
  const s = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://x");
    if (u.pathname === "/api/places") {
      const q = u.searchParams.get("q"); const [lat, lon] = (u.searchParams.get("near") ?? "").split(",").map(Number);
      await new Promise((r) => setTimeout(r, typeof net.delay === "function" ? net.delay(q) : net.delay));
      if (net.fail) return res.writeHead(503).end();
      return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ places: find(q, { lat, lon }) }));
    }
    const f = path.join(D, u.pathname);
    if (!fs.existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": { ".js": "text/javascript", ".css": "text/css", ".html": "text/html" }[path.extname(f)] ?? "" }).end(fs.readFileSync(f));
  });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${s.address().port}`, close: () => s.close() };
}
export async function start(browser, url, variant = "new", ctxOpts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...ctxOpts });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("ERR", e.message.slice(0, 200)));
  await page.route(/open-meteo|bigdatacloud/, (r) => r.abort());
  await page.goto(`${url}/${variant}.html`);
  await page.click("text=open");
  await page.waitForSelector("#palette-list");
  return { ctx, page };
}
export const seen = (page) => page.evaluate(() => ({ typed: document.querySelector("input").value, status: document.querySelector("[role=dialog] [role=status]")?.textContent, rows: [...document.querySelectorAll("[role=option]")].map((o) => (o.getAttribute("aria-selected") === "true" ? "> " : "") + o.innerText.replace(/\s+/g, " ")), active: document.querySelector("input").getAttribute("aria-activedescendant") }));
export const place = (page) => page.evaluate(() => { const s = app.getState(); return `${s.location.name} [${s.location.source}] ${s.paletteOpen ? "search open" : "search closed"}`; });
