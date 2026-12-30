const { chromium } = require("playwright"); const fs = require("node:fs");
const U = (process.env.OUT ?? "."); const secs = Number(process.argv[2] ?? 600); const tag = process.argv[3] ?? "a";
const out = (s) => { const l = `${new Date().toISOString().slice(11, 23)} ${s}`; console.log(l); };
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  const pages = {};
  for (const mode of ["daily", "severe"]) {
    const ctx = await b.newContext({ viewport: { width: 412, height: 900 }, serviceWorkers: "block" }); const p = await ctx.newPage(); pages[mode] = p;
    p.on("response", async (r) => { if (!r.url().includes("/api/world-warnings")) return; let s = ""; try { if (r.status() === 200 && !r.url().includes("pack") && !r.url().includes("words")) { const d = await r.json(); s = d.sources.filter((x) => x.id === "is").map((x) => JSON.stringify(x.tells) + " pack " + x.pack).join() + " IS warnings: " + (d.warnings ?? d.sources.find((x) => x.id === "is")?.warnings ?? []).map((w) => w.id).join(","); } } catch (e) { s = String(e).slice(0, 80); } out(`${mode} ${r.status()} ${r.url().slice(21)} ${s}`); });
    p.on("pageerror", (e) => out(`${mode} PAGEERROR ${String(e).slice(0, 200)}`));
    await p.goto(`http://localhost:3397/?mode=${mode}&lat=66.07&lon=-23.13&name=Isafjordur,%20Iceland`, { waitUntil: "domcontentloaded" }).catch((e) => out(String(e)));
  }
  const last = {}; let n = 0; const end = Date.now() + secs * 1000;
  while (Date.now() < end) {
    for (const [mode, p] of Object.entries(pages)) {
      const text = await p.evaluate(() => { const all = [...document.querySelectorAll("body *")].filter((e) => !e.children.length || e.tagName === "H1" || e.tagName === "H2").map((e) => e.textContent.trim()); return [...new Set(all.filter((t) => t.length < 260 && /gale|storm (west|east|north|south)|Icelandic|missing a warning|No weather warning|Checking warnings|can't (check|get)|list is from|may have been withdrawn|official warnings/i.test(t)))].join(" | "); }).catch((e) => "ERR " + String(e).slice(0, 100));
      const drawn = await p.evaluate(() => 0).catch(() => 0);
      if (text !== last[mode]) { last[mode] = text; n++; out(`${mode} SAYS #${n}: ${text.slice(0, 900)}`); await p.waitForTimeout(700); await p.screenshot({ path: `${U}/shots/${tag}-${String(n).padStart(2, "0")}-${mode}.png` }).catch(() => {}); }
    }
    if (fs.existsSync(`${U}/shot-now`)) { fs.unlinkSync(`${U}/shot-now`); for (const [mode, p] of Object.entries(pages)) await p.screenshot({ path: `${U}/shots/${tag}-now-${Date.now()}-${mode}.png` }).catch(() => {}); }
    await new Promise((r) => setTimeout(r, 1000));
  }
  await b.close();
})();
