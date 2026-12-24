const { launch, open, cap, names } = require("./lib.cjs");
const fs = require("fs"); const out = __dirname + "/pics"; fs.mkdirSync(out, { recursive: true });
const sets = [
  ["phone", { viewport: { width: 390, height: 844 } }],
  ["phone-spanish", { viewport: { width: 390, height: 844 }, lang: "es" }],
  ["computer", { viewport: { width: 1280, height: 800 }, scale: 1.5, theme: "light" }],
  ["small-phone-large-text", { viewport: { width: 360, height: 640 }, font: 32 }],
  ["small-phone-large-text-spanish", { viewport: { width: 360, height: 640 }, font: 32, lang: "es" }],
];
const towns = [["miami-beach", { name: "Miami Beach, Florida", lat: 25.7907, lon: -80.13, source: "search" }], ["honolulu", { name: "Honolulu, Hawaii", lat: 21.3069, lon: -157.8583, source: "search" }], ["leadville", { name: "Leadville, Colorado", lat: 39.2508, lon: -106.2925, source: "search" }], ["international-falls", { name: "International Falls, Minnesota", lat: 48.6011, lon: -93.4105, source: "search" }]];
async function town(b, [name, location]) {
  const { page } = await open(b, {}, { viewport: { width: 1280, height: 800 }, scale: 1, clock: true, location }); const n = names.en;
  await page.getByRole("button", { name: n.open }).click(); await page.clock.runFor(1500); await page.getByRole("button", { name: n.start }).waitFor(); await page.waitForTimeout(700); await page.clock.runFor(500); await page.getByRole("button", { name: n.start }).click(); await page.getByRole("button", { name: n.safe }).waitFor();
  for (let i = 0; i < 16; i++) { await page.clock.runFor(6000); await page.waitForTimeout(i ? 30 : 4000); } await page.waitForTimeout(700); await page.screenshot({ path: `${out}/town-${name}.png` }); console.log(name, "pictures", page.errors);
}
async function flood(b, [name, o]) { const f = [cap("Flood Warning", { n: 1 }), cap("Red Flag Warning", { n: 2 })]; const { page } = await open(b, { alerts: () => f }, o); await page.getByRole("button", { name: names[o.lang ?? "en"].open }).click(); await page.locator("[data-real-beside]").scrollIntoViewIfNeeded(); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}/${name}-with-a-river-flood.png` }); console.log(name, "flood pictures", page.errors); }
async function run(b, [name, o]) {
  const s = {}; const { page } = await open(b, s, { ...o, clock: true }); const n = names[o.lang ?? "en"]; let i = 0; const wide = [];
  const shot = async (what) => { await page.waitForTimeout(700); const over = await page.evaluate(() => { const d = document.querySelector("dialog[open]"); if (!d) return document.documentElement.scrollWidth > innerWidth ? "page" : ""; return [d, ...d.querySelectorAll("*")].filter((e) => !e.closest(".maplibregl-map") && !e.closest("[aria-hidden]") && !e.classList.contains("sr-only") && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.tagName + "." + e.className).slice(0, 3).join(" "); }); if (over) wide.push(what + ": " + over);
    const hidden = await page.evaluate(() => { const d = document.querySelector("dialog[open]"); if (!d) return ""; const h = d.querySelector("h1"); const r = document.createRange(); r.selectNodeContents(h); const w = r.getBoundingClientRect(); const bad = []; if (visualViewport.offsetTop || visualViewport.offsetLeft || innerWidth !== screen.width && screen.width < 700) bad.push("frame slid away"); if (w.top < 0 || w.left < 0 || w.right > innerWidth || w.bottom > innerHeight) bad.push("headline off the screen"); const b = d.querySelector("header button")?.getBoundingClientRect(); if (b && b.left < w.right) bad.push("button over the word"); for (const m of d.querySelectorAll("figure .rotate-12, figure .-rotate-12")) { const f = m.closest(".relative").getBoundingClientRect(), x = m.getBoundingClientRect(); if (f.width && (x.left < f.left - 4 || x.right > f.right + 4)) bad.push("word on the map cut"); } return bad.join(); }); if (hidden) wide.push(what + ": " + hidden); await page.screenshot({ path: `${out}/${name}-${++i}-${what}.png` }); };
  const go = async (ms) => { for (; ms > 0; ms -= 2000) await page.clock.runFor(Math.min(ms, 2000)); };
  const open1 = page.getByRole("button", { name: n.open }); await open1.scrollIntoViewIfNeeded(); await go(1000); await shot("where-it-is");
  await open1.click(); const start = page.getByRole("button", { name: n.start }); await start.waitFor(); await go(2000); await shot("before");
  await page.getByRole("radio").nth(2).check(); await go(300); await page.getByRole("radio").nth(2).scrollIntoViewIfNeeded(); await shot("mobile-home"); await page.getByRole("radio").nth(0).check();
  await start.scrollIntoViewIfNeeded(); await shot("before-choices"); await page.waitForTimeout(500); await start.click(); await page.getByRole("button", { name: n.safe }).waitFor();
  await go(3000); await page.waitForTimeout(3500); await go(2000); await shot("warning");
  if (page.viewportSize().width < 700) { await page.locator("figure").first().scrollIntoViewIfNeeded(); await page.waitForTimeout(1500); await go(1000); await shot("radar"); }
  await go(26000); await page.locator("dialog h1 + p").first().scrollIntoViewIfNeeded(); await page.evaluate(() => document.querySelector("dialog .overflow-y-auto").scrollTo(0, 0)); await shot("update");
  await go(20000); await page.getByRole("button", { name: n.safe }).click(); await go(1000); await shot("in-the-safe-place");
  await go(42000); if (page.viewportSize().width < 700) await page.locator("figure").first().scrollIntoViewIfNeeded(); await page.waitForTimeout(800); await shot("tornado-here");
  await go(58000); await shot("result"); await page.evaluate(() => document.querySelector("dialog .overflow-y-auto").scrollTo(0, 1e5)); await shot("result-below");
  if (name !== "computer" && !name.startsWith("small")) {}
  await page.getByRole("button", { name: { en: "Practice again", es: "Repetir el simulacro" }[o.lang ?? "en"] }).click(); await go(1500); await page.waitForTimeout(500); await start.click(); await page.getByRole("button", { name: n.safe }).waitFor();
  s.alerts = () => [cap("Tornado Warning")]; await go(66000); await page.locator("dialog[data-real-warning]").waitFor(); await shot("real-warning-comes"); await go(1000); await page.locator("dialog[data-real-warning] button").last().click(); await page.locator("[data-real-bar]").scrollIntoViewIfNeeded(); await go(500); await shot("still-said-after-close"); await page.getByRole("button", { name: n.open }).click(); await page.locator("dialog[data-real-warning]").waitFor(); s.alerts = () => []; await go(66000); await shot("it-is-over");
  console.log(name, i, "pictures", page.errors, wide.length ? "TOO WIDE " + wide.join(" | ") : "fits");
}
(async () => { const b = await launch(); const only = process.argv[2]; sets.push(["320", { viewport: { width: 320, height: 568 }, font: 32, lang: "es" }]); await Promise.all(sets.filter(([n]) => !only || n === only).map((x) => run(b, x).catch((e) => console.log("FAIL", x[0], e.message.slice(0, 500))))); if (!only || only === "towns") await Promise.all(towns.map((x) => town(b, x).catch((e) => console.log("FAIL", x[0], e.message.slice(0, 300))))); if (!only || only === "flood") for (const x of sets.slice(0, 5)) await flood(b, x).catch((e) => console.log("FAIL", x[0], e.message.slice(0, 300))); await b.close(); })();
