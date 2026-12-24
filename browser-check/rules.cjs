const { launch, open, cap, names, URL0 } = require("./lib.cjs");
const n = names.en, P = "dialog[data-practice]", R = "dialog[data-real-warning]";
const moore = { id: "m", name: "Moore, Oklahoma", lat: 35.339, lon: -97.487 };
const ok = (c, m) => { if (!c) throw new Error(m); };
const openIt = (page) => page.getByRole("button", { name: n.open }).click();
const startIt = async (page) => { const b = page.getByRole("button", { name: n.start }); await b.waitFor(); await page.waitForFunction((t) => [...document.querySelectorAll("button")].some((x) => x.textContent === t && !x.disabled), n.start); await b.click(); await page.getByRole("button", { name: n.safe }).waitFor(); };
const tests = {
  async "4 never by itself, gone after a reload and after going back"(b) {
    const { page } = await open(b, {});
    await page.getByRole("button", { name: n.open }).waitFor();
    ok(!(await page.locator(P).count()), "open by itself");
    for (const q of ["/alerts?practice=1#practice", "/settings?tab=alerts&practice=1"]) { await page.goto(URL0 + q); await page.waitForTimeout(1500); ok(!(await page.locator(P).count()), "opened by a link"); }
    await page.goto(URL0 + "/alerts"); const before = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !/queries/.test(k)).sort()));
    await openIt(page); await startIt(page); await page.waitForTimeout(1000);
    const during = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !/queries/.test(k)).sort()));
    ok(before === during, "storage changed: " + during);
    ok(!/practice/i.test(await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, location.href, history.state]))), "something kept");
    await page.reload(); await page.getByRole("button", { name: n.open }).waitFor(); await page.waitForTimeout(1500);
    ok(!(await page.locator(P).count()) && !/PRACTICE/.test(await page.title()), "there after a reload");
    await openIt(page); await startIt(page); await page.goto(URL0 + "/history"); await page.goBack(); await page.waitForTimeout(1500);
    ok(!(await page.locator(P).count()), "there after going back");
  },
  async "4/6 Stop and Escape end it, on every screen"(b) {
    const { page } = await open(b, {});
    for (const how of ["stop", "escape"]) for (const started of [false, true]) {
      await openIt(page); if (started) await startIt(page); else await page.getByRole("button", { name: n.start }).waitFor();
      if (how === "escape") await page.keyboard.press("Escape"); else await page.locator(P + " header button").click();
      await page.waitForTimeout(400); ok(!(await page.locator(P).count()), how); ok(!/PRACTICE/.test(await page.title()), "title stayed");
    }
  },
  async "1/2 the word on every screen; nothing sent, no notification"(b) {
    const { page, ctx } = await open(b, {}, { clock: true });
    await ctx.addInitScript(() => {}); await page.evaluate(() => { window.told = 0; window.Notification = class { static permission = "granted"; constructor() { window.told++; } }; });
    const sent = []; page.on("request", (r) => sent.push(r.method() + " " + r.url()));
    const word = async (at) => { ok(/PRACTICE/.test(await page.title()), at + " title"); const h = page.locator(P + " h1"); ok((await h.textContent()) === "PRACTICE" && (await h.boundingBox()).height > 25 && (await h.isVisible()), at + " h1"); ok(/PRACTICE: not a real warning/.test(await page.locator(P + " footer").textContent()), at + " footer"); const l = await page.locator(P + " [aria-live]").textContent(); ok(!l || l.startsWith("Practice, not a real warning."), at + " spoken: " + l); return l; };
    await openIt(page); await page.clock.runFor(1500); await page.getByRole("button", { name: n.start }).waitFor(); await word("start");
    const heard = new Set(); await startIt(page);
    for (let s = 0; s < 92; s += 2) { await page.clock.runFor(2000); heard.add(await word("run " + s)); }
    await page.getByRole("button", { name: n.safe }).click(); await page.clock.runFor(600);
    for (let s = 0; s < 62; s += 2) { await page.clock.runFor(2000); heard.add(await word("safe " + s)); }
    const text = await page.locator(P).innerText(); ok(/The practice is over/.test(text) && /It took you 1 min 3\d s to get/.test(text), "result: " + text.slice(0, 400));
    console.log([...heard].join("\n   "));
    const other = sent.filter((u) => !/^GET (https:\/\/api\.weather\.gov\/alerts|https:\/\/[\w.]*cartocdn|http:\/\/localhost:3100\/(practice|_next|vendor|fonts|icons|api\/(alerts|auth\/me|own-map))|blob:|data:)/.test(u)); console.log("   other requests:", [...new Set(other.map((u) => u.replace(/\?.*/, "")))]);
    ok(!sent.some((u) => !u.startsWith("GET ")), "sent something"); ok((await page.evaluate(() => window.told)) === 0, "notified");
  },
  async "3 a real warning for the selected place stops it, and is shown"(b) {
    const s = {}; const { page } = await open(b, s, { clock: true });
    await openIt(page); await page.clock.runFor(1500); await startIt(page); await page.clock.runFor(5000);
    s.alerts = () => [cap("Tornado Warning")]; await page.clock.runFor(62_000); await page.locator(R).waitFor({ timeout: 8000 });
    ok(!(await page.locator(P).count()), "practice still there"); ok(!/PRACTICE/.test(await page.title()), "title");
    const text = await page.locator(R).innerText(); console.log("  ", text.replace(/\n+/g, " / ")); ok(/^This is real/.test(text) && /The practice has stopped/.test(text) && /Tornado Warning/.test(text) && /Take cover now/.test(text) && !/PRACTICE/.test(text), text);
    s.alerts = () => []; await page.clock.runFor(125_000); ok((await page.locator(R).count()) && !(await page.locator(P).count()), "came back"); s.alerts = () => [cap("Tornado Warning")];
    await page.getByRole("button", { name: "Read the warning" }).click(); await page.clock.runFor(3000); await page.waitForURL(URL0 + "/"); await page.clock.runFor(3000);
    ok(/Tornado Warning/.test(await page.locator("body").innerText()), "not on the page"); console.log("   sheet:", (await page.getByRole("dialog").allInnerTexts()).join().slice(0, 90).replace(/\n+/g, " / "));
  },
  async "3 the same for a saved place, with notifications off"(b) {
    const s = {}; const { page } = await open(b, s, { clock: true, places: [moore] });
    await openIt(page); await page.clock.runFor(1500); await startIt(page);
    s.alerts = (lat) => (lat > 35.3 ? [cap("Severe Thunderstorm Warning")] : []); await page.clock.runFor(62_000); await page.locator(R).waitFor({ timeout: 8000 });
    ok(/for Moore: Severe Thunderstorm Warning/.test(await page.locator(R).innerText()), await page.locator(R).innerText()); ok(!(await page.locator(P).count()), "still there");
    await page.getByRole("button", { name: "Read the warning" }).click(); await page.waitForURL(URL0 + "/"); await page.clock.runFor(4000); const body = await page.locator("body").innerText(); ok(/Moore/.test(body) && /Severe Thunderstorm Warning/.test(body), "not that place's page");
  },
  async "3 can't be opened while one is in effect, also with a clock hours fast"(b) {
    for (const hours of [0, 5, -5]) {
      const sent = Date.now(); const s = { alerts: () => [cap("Tornado Warning", { sent: new Date(sent).toISOString(), expires: new Date(sent + 45 * 6e4).toISOString(), ends: new Date(sent + 45 * 6e4).toISOString() })] };
      const { page, ctx } = await open(b, s);
      await ctx.clock.install({ time: Date.now() + hours * 3_600_000 }); await page.reload();
      await openIt(page); await page.locator(R).waitFor({ timeout: 15000 }); ok(!(await page.locator(P).count()), "practice at " + hours); ok(!/has stopped/.test(await page.locator(R).innerText()), "words");
    }
  },
  async "3 the clock set by hours while it runs doesn't matter"(b) {
    const s = {}; const { page } = await open(b, s, { clock: true });
    await openIt(page); await page.clock.runFor(1500); await startIt(page); await page.clock.runFor(3000);
    await page.clock.setSystemTime(Date.now() - 3 * 3_600_000); await page.clock.runFor(3000); ok(await page.getByRole("button", { name: n.safe }).isVisible(), "ended by a clock set back");
    s.alerts = () => [cap("Tornado Warning")]; await page.clock.runFor(62_000); await page.locator(R).waitFor({ timeout: 8000 });
  },
  async "3 offline: can't start; a short loss is all right; a long one ends it"(b) {
    const s = { down: true }; let { page } = await open(b, s, { clock: true });
    await openIt(page); for (let i = 0; i < 25; i++) { ok(await page.getByRole("button", { name: n.start }).isDisabled(), "may start while asking"); if (/can't check for real/.test(await page.locator(P).innerText())) break; await page.clock.runFor(1000); await page.waitForTimeout(100); } ok(/can't check for real warnings right now, so the practice can't start/.test(await page.locator(P).innerText()), await page.locator(P).innerText()); ok(await page.getByRole("button", { name: n.start }).isDisabled(), "may start");
    s.down = false; ({ page } = await open(b, s, { clock: true })); await openIt(page); await page.clock.runFor(1500); await page.getByText(n.full).click(); await startIt(page);
    s.down = true; await page.context().setOffline(true); await page.clock.runFor(200_000); ok(await page.getByRole("button", { name: n.safe }).isVisible(), "ended after a short loss");
    for (let i = 0; i < 14; i++) { await page.clock.runFor(10_000); await page.waitForTimeout(30); } const text = await page.locator(P).innerText(); ok(/The practice has ended/.test(text) && /can't go on/.test(text), text);
  },
  async "1 the voice: the word first, only one on the device, silent after Stop and in the quiet version"(b) {
    for (const [local, quiet] of [[true, false], [true, true], [false, false]]) {
      const { page, ctx } = await open(b, {}, { clock: true });
      await ctx.addInitScript((local) => { window.said = []; const synth = { getVoices: () => [{ lang: "en-US", localService: local, name: "x" }], speak: (u) => window.said.push(u.text), cancel: () => window.said.push("(hush)"), addEventListener() {}, removeEventListener() {} }; Object.defineProperty(window, "speechSynthesis", { value: synth }); window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } }; }, local);
      await page.reload(); await openIt(page); await page.clock.runFor(1500); ok(/With a voice/.test(await page.locator(P).innerText()) === local, "offers a voice"); if (quiet) await page.getByText(n.quiet, { exact: true }).click(); await startIt(page);
      for (let i = 0; i < 25; i++) await page.clock.runFor(2000); if (quiet) ok(!/\d+ minute/.test(await page.locator(P).innerText()), "a countdown in the quiet version");
      await page.locator(P + " header button").click(); await page.waitForTimeout(200); const said = await page.evaluate(() => window.said); const words = said.filter((x) => x !== "(hush)");
      ok(words.length === (local && !quiet ? 3 : 0), JSON.stringify(said)); ok(words.every((w) => w.startsWith("Practice, not a real warning.")), "word"); ok(said.at(-1) === "(hush)", "goes on talking");
    }
  },
  async "3 an old list from our server isn't enough"(b) {
    const s = { old: 240 }; const { page } = await open(b, s); await openIt(page); await page.waitForTimeout(12_500);
    ok(await page.getByRole("button", { name: n.start }).isDisabled(), "may start on a list from 4 minutes ago"); ok(/can't check/.test(await page.locator(P).innerText()), "words");
  },
  async "3 a warning that comes between opening and starting"(b) {
    const s = {}; const { page } = await open(b, s); await openIt(page); await page.waitForFunction((t) => [...document.querySelectorAll("button")].some((x) => x.textContent === t && !x.disabled), n.start);
    await page.waitForTimeout(1200); s.alerts = () => [cap("Tornado Watch")]; await page.getByRole("button", { name: n.start }).click(); await page.locator(R).waitFor({ timeout: 8000 }); ok(!(await page.locator(P).count()), "started");
  },
};
(async () => {
  const b = await launch(); const only = process.argv[2]; let bad = 0;
  const list = Object.entries(tests).filter(([k]) => !only || k.includes(only));
  const next = async () => { for (let t; (t = list.shift()); ) { const at = Date.now(); try { await t[1](b); console.log("ok  ", t[0], Date.now() - at, "ms"); } catch (e) { bad++; console.log("FAIL", t[0], "\n     ", String(e.message).slice(0, 700)); } } };
  await Promise.all([next(), next(), next()]); await b.close(); console.log(bad ? bad + " failed" : "all passed");
})();
