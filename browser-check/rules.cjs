const { launch, open, cap, own, names, URL0 } = require("./lib.cjs");
const n = names.en, P = "dialog[data-practice]", R = "dialog[data-real-warning]", B = "[data-real-bar]";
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
    await page.goto(URL0 + "/alerts"); const before = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !/queries|:feed:/.test(k)).sort()));
    await openIt(page); await startIt(page); await page.waitForTimeout(1000);
    const during = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !/queries|:feed:/.test(k)).sort()));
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
    s.alerts = () => []; await page.clock.runFor(125_000); ok((await page.locator(R).count()) && !(await page.locator(P).count()), "came back"); s.alerts = () => [cap("Tornado Warning")]; await page.clock.runFor(62_000);
    await page.clock.runFor(1000); await page.locator(R).getByRole("button", { name: "Read the warning" }).click(); await page.clock.runFor(3000); await page.waitForURL(URL0 + "/"); await page.clock.runFor(3000);
    ok(/Tornado Warning/.test(await page.locator("body").innerText()), "not on the page"); console.log("   sheet:", (await page.getByRole("dialog").allInnerTexts()).join().slice(0, 90).replace(/\n+/g, " / "));
  },
  async "3 the same for a saved place, with notifications off"(b) {
    const s = {}; const { page } = await open(b, s, { clock: true, places: [moore] });
    await openIt(page); await page.clock.runFor(1500); await startIt(page);
    s.alerts = (lat) => (lat > 35.3 ? [cap("Severe Thunderstorm Warning")] : []); await page.clock.runFor(62_000); await page.locator(R).waitFor({ timeout: 8000 });
    ok(/for Moore: Severe Thunderstorm Warning/.test(await page.locator(R).innerText()), await page.locator(R).innerText()); ok(!(await page.locator(P).count()), "still there");
    await page.clock.runFor(1000); await page.locator(R).getByRole("button", { name: "Read the warning" }).click(); await page.waitForURL(URL0 + "/"); await page.clock.runFor(4000); const body = await page.locator("body").innerText(); ok(/Moore/.test(body) && /Severe Thunderstorm Warning/.test(body), "not that place's page");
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
    const s = { down: true }; let { page } = await open(b, s, { clock: true }); let got = 0; page.on("requestfinished", (r) => /\/practice\/.*webp/.test(r.url()) && got++);
    await openIt(page); await page.getByRole("button", { name: n.start }).waitFor(); /* The radar's pictures are here: without them it rightly offers "Try again" in the button's place. */ for (let i = 0; i < 40 && got < 10; i++) await page.waitForTimeout(250); ok(got >= 10, "pictures: " + got); await page.context().setOffline(true); for (let i = 0; i < 25; i++) { ok(await page.getByRole("button", { name: n.start }).isDisabled(), "may start while asking"); if (/can't check for real warnings right now, so the practice can't start. It needs a connection/.test(await page.locator(P).innerText())) break; await page.clock.runFor(1000); await page.waitForTimeout(100); } ok(/can't check for real warnings right now, so the practice can't start/.test(await page.locator(P).innerText()), await page.locator(P).innerText()); ok(await page.getByRole("button", { name: n.start }).isDisabled(), "may start");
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
  async "2/3 a real warning in the middle is still told as a notification, once and as itself; a second tab has nothing"(b) {
    const s = {}; const { page, ctx } = await open(b, s, { clock: true, places: [moore], settings: { enabled: true, watchCurrent: true, level: "warnings" } });
    await ctx.addInitScript(() => { window.told = []; class N { static permission = "granted"; static requestPermission = async () => "granted"; constructor(t, o) { this.title = t; this.body = o?.body; /* Silent: the same one with new words, as at midnight. */ if (!o?.silent) window.told.push(t + " | " + (o?.body ?? "")); } addEventListener() {} close() {} } window.Notification = N; delete Navigator.prototype.serviceWorker; });
    await page.reload(); const place = await page.evaluate(() => JSON.parse(localStorage.getItem("stormcentral:v1")).state.location);
    await openIt(page); await page.clock.runFor(1500); await startIt(page); await page.clock.runFor(5000);
    const other = await ctx.newPage(); await other.goto(URL0 + "/"); await other.waitForTimeout(1500); ok(!/PRACTICE/.test(await other.title()) && !/PRACTICE/.test(await other.locator("body").innerText()), "seen in another tab"); await other.close();
    const same = cap("Tornado Warning"); s.alerts = () => [same]; await page.clock.runFor(62_000); await page.locator(R).waitFor(); for (let i = 0; i < 10; i++) { await page.clock.runFor(20_000); await page.waitForTimeout(50); }
    const told = await page.evaluate(() => window.told); console.log("   told:", told.map((x) => x.slice(0, 80))); ok(told.length === 2 && told.every((x) => /Tornado Warning/.test(x) && !/practice/i.test(x)), "told " + JSON.stringify(told)); ok(new Set(told).size === told.length, "told twice");
    ok(JSON.stringify(place) === JSON.stringify(await page.evaluate(() => JSON.parse(localStorage.getItem("stormcentral:v1")).state.location)), "place changed");
  },
  async "4 the full version from start to end, and a mobile home"(b) {
    const { page } = await open(b, {}, { clock: true }); await openIt(page); await page.clock.runFor(1500); await page.getByText(n.full).click(); await page.getByText("A mobile home", { exact: true }).click(); ok(/Where would you go\?/.test(await page.locator(P).innerText()), "question"); await startIt(page);
    const text = await page.locator(P).innerText(); ok(/closest sturdy shelter/.test(text) && !/Go to a basement or an inside room/.test(text), "words for a mobile home"); ok(!/\d:\d\d|April/.test(text), "a time or date beside now");
    for (let i = 0; i < 88; i++) await page.clock.runFor(10_000); ok(/has passed/.test(await page.locator(P).innerText()), "not passed after 14:40"); for (let i = 0; i < 4; i++) await page.clock.runFor(10_000);
    const end = await page.locator(P).innerText(); ok(/There is no time/.test(end) && /no time at all/.test(end) && !/2 minutes/.test(end), end.slice(0, 300));
  },
  async "3 a river flood stands beside it by name; a tornado warning on top still ends it"(b) {
    const flood = cap("Flood Warning", { n: 1 }), red = cap("Red Flag Warning", { n: 2 }), s = { alerts: () => [flood, red] }; const { page } = await open(b, s, { clock: true });
    await openIt(page); await page.clock.runFor(1500); const box = page.locator("[data-real-beside]"); await box.waitFor(); const text = await box.innerText(); console.log("  ", text.replace(/\n+/g, " / ")); ok(/^This is real, and in effect now/.test(text) && /Flood Warning for Norman/.test(text) && /Red Flag Warning for Norman/.test(text), text);
    await startIt(page); await page.clock.runFor(70_000); ok((await page.locator(P).count()) && !(await page.locator(R).count()), "ended by a flood"); ok(!(await box.count()), "beside the practice warning");
    const t = cap("Tornado Warning"); s.alerts = () => [flood, t]; await page.clock.runFor(62_000); await page.locator(R).waitFor(); ok(/Tornado Warning/.test(await page.locator(R).innerText()), "which"); await page.clock.runFor(1000); await page.locator(R).getByRole("button", { name: "Close" }).click(); await page.clock.runFor(500); await page.locator("[data-red-bar].on-warn").waitFor(); ok(!(await page.locator(B).count()), "said twice");
    s.alerts = () => [flood, red]; await page.clock.runFor(62_000); await openIt(page); await page.clock.runFor(1500); await box.getByRole("button", { name: /Flood/ }).click(); await page.waitForURL(URL0 + "/"); await page.clock.runFor(3000); ok(!(await page.locator(P).count()) && /Flood Warning/.test(await page.locator("body").innerText()), "link"); 
  },
  async "3 only a part of the list (the weather service refuses questions) isn't enough to start; a short time of it is all right"(b) {
    const s = { partial: true }; const { page } = await open(b, s, { clock: true }); await openIt(page); const start = page.getByRole("button", { name: n.start }); await start.waitFor();
    let said = false; for (let i = 0; i < 20; i++) { ok(await start.isDisabled(), "may start on a part"); await page.clock.runFor(1000); await page.waitForTimeout(60); said ||= /The list of all warnings couldn't be checked right now/.test(await page.locator(P).innerText()); } ok(said, "words");
    s.partial = false; await page.clock.runFor(12_000); await page.getByText(n.full).click(); await startIt(page); s.partial = true; for (let i = 0; i < 18; i++) await page.clock.runFor(10_000); ok(await page.getByRole("button", { name: n.safe }).isVisible(), "ended at once");
    for (let i = 0; i < 16; i++) { await page.clock.runFor(10_000); await page.waitForTimeout(30); } ok(/The practice has ended/.test(await page.locator(P).innerText()), "goes on for more than 5 minutes");
  },
  async "3 the most serious one always has the screen, wherever it is; then it's said to be over"(b) {
    const s = {}; const { page } = await open(b, s, { clock: true, places: [moore] }); const text = () => page.locator(R).innerText();
    const wind = cap("High Wind Warning", { n: 1 }), tor = cap("Tornado Warning", { n: 2 }), ff = cap("Flash Flood Warning", { n: 3 });
    await openIt(page); await page.clock.runFor(1500); await startIt(page); s.alerts = (lat) => (lat > 35.3 ? [] : [wind]); await page.clock.runFor(62_000); await page.locator(R).waitFor();
    let x = await text(); ok(/In effect for Norman\n+High Wind Warning until/.test(x) && !/Read the full text/.test(x), x);
    s.alerts = (lat) => (lat > 35.3 ? [tor] : [wind]); await page.clock.runFor(62_000); await page.locator(R).getByText(/Moore: Tornado Warning/).first().waitFor().catch(() => {}); x = await text(); ok(/In effect for Moore: Tornado Warning until/.test(x) && /Take cover now\n+Go to a basement or an inside room/.test(x) && /The app then shows Moore, Oklahoma/.test(x) && /The practice has stopped/.test(x), x); ok((await page.locator(R).count()) === 1, "two screens"); console.log("  ", x.replace(/\n+/g, " / "));
    s.alerts = (lat) => (lat > 35.3 ? [tor, ff] : [wind]); await page.clock.runFor(62_000); await page.locator(R).getByText(/not in a basement that can flood/).first().waitFor().catch(() => {}); x = await text(); ok(/not in a basement that can flood/.test(x), "sent to a basement in a flood: " + x);
    s.alerts = (lat) => (lat > 35.3 ? [] : [wind]); await page.clock.runFor(62_000); await page.locator(R).getByText(/High Wind Warning/).first().waitFor().catch(() => {}); x = await text(); ok(/High Wind Warning/.test(x) && /Norman/.test(x), x);
    s.alerts = () => []; s.down = true; await page.context().setOffline(true); await page.clock.runFor(120_000); ok(/This is real/.test(await text()), "over without knowing"); s.down = false; await page.context().setOffline(false); await page.clock.runFor(62_000); x = await text(); console.log("  ", x.replace(/\n+/g, " / ")); ok(/^This was real/.test(x) && /no longer listed/.test(x) && !/In effect/.test(x) && !/Read the warning/.test(x), x);
    await page.locator(R).getByRole("button", { name: "Close" }).click(); await page.clock.runFor(500); ok(!(await page.locator(R + "," + B + "," + P).count()), "something left"); ok(await page.evaluate((t) => document.activeElement?.textContent === t, n.open), "focus");
  },
  async "3/7 the first moment takes no press; after Close the page still says it, until it's over; the focus goes back"(b) {
    const s = {}; const { page } = await open(b, s, { clock: true, places: [moore], viewport: { width: 320, height: 568 } }); const tor = cap("Tornado Warning");
    await openIt(page); await page.clock.runFor(1500); await startIt(page); await page.clock.runFor(2000); const at = await page.getByRole("button", { name: n.safe }).boundingBox(); s.alerts = (lat) => (lat > 35.3 ? [tor] : []); await page.clock.runFor(62_000); await page.locator(R).waitFor(); await page.clock.runFor(0);
    // The clock stands still: this is the first moment.
    s.alerts = (lat) => (lat > 35.3 ? [cap("Tornado Warning", { n: 9 })] : []); await page.evaluate(() => 0); const close = page.locator(R).getByRole("button", { name: "Close" });
    const fresh = await open(b, { alerts: (lat) => (lat > 35.3 ? [tor] : []) }, { clock: true, places: [moore], viewport: { width: 320, height: 568 } }); await fresh.page.getByRole("button", { name: n.open }).waitFor(); await fresh.page.clock.pauseAt(new Date(Date.now() + 30_000)); await openIt(fresh.page); for (let i = 0; i < 20 && !(await fresh.page.locator(R).count()); i++) { await fresh.page.clock.runFor(20); await fresh.page.waitForTimeout(100); } await fresh.page.locator(R).waitFor(); await fresh.page.keyboard.press("Escape"); await fresh.page.locator(R).getByRole("button", { name: "Close" }).click(); await fresh.page.locator(R).getByRole("button", { name: "Read the warning" }).click(); ok(await fresh.page.locator(R).count(), "closed by a press in the first moment"); await fresh.page.clock.runFor(900); await fresh.page.keyboard.press("Escape"); await fresh.page.locator(B).waitFor(); ok(!(await fresh.page.locator(R).count()), "Escape later");
    await page.clock.runFor(1000); await close.click(); const bar = page.locator(B); await bar.waitFor(); const x = await bar.innerText(); console.log("  ", x.replace(/\n+/g, " / ")); ok(/Tornado Warning until/.test(x) && /Take cover now/.test(x) && (await bar.evaluate((e) => getComputedStyle(e).backgroundColor)) === "rgb(200, 16, 46)", x); await page.clock.runFor(300); ok(await page.evaluate((t) => document.activeElement?.textContent === t, n.open), "focus");
    ok(await bar.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }), "bar not on the screen"); await openIt(page); await page.locator(R).waitFor(); ok(!/has stopped/.test(await page.locator(R).innerText()), "says that a practice stopped"); await page.clock.runFor(1000); await page.locator(R).getByRole("button", { name: "Close" }).click(); await bar.waitFor();
    s.alerts = () => []; await page.clock.runFor(62_000); await page.waitForTimeout(200); ok(!(await bar.count()), "bar stays"); await openIt(page); await page.clock.runFor(1500); await page.getByRole("button", { name: n.start }).waitFor();
  },
  async "3/7 after Close no warning stands there twice: the page's own red bar has the selected place's, the practice's the others"(b) {
    const M = "[data-red-bar].on-warn", tor = cap("Tornado Warning"), at = (here, there) => (lat) => (lat > 35.3 ? there : here);
    const closeIt = async (page) => { await openIt(page); await page.locator(R).waitFor(); await page.waitForTimeout(1000); await page.locator(R).getByRole("button", { name: "Close" }).click(); await page.waitForTimeout(700); };
    const bars = async (page) => [await page.locator(M).count(), await page.locator(B).count()].join();
    const cases = [["selected", at([tor], []), "1,0"], ["saved", at([], [tor]), "0,1"], ["both the same", at([tor], [tor]), "1,0"], ["two", at([tor], [cap("Tornado Warning", { n: 2 })]), "1,1"], ["orange", at([cap("Severe Thunderstorm Warning")], []), "0,1"], ["orange here, red there", at([cap("Severe Thunderstorm Warning")], [tor]), "0,2"]];
    await Promise.all(cases.map(async ([name, alerts, want]) => { const { page } = await open(b, { alerts }, { places: [moore] }); await page.getByRole("button", { name: n.open }).waitFor(); await closeIt(page); const got = await bars(page); ok(got === want, name + ": " + got + " instead of " + want); if (want === "1,1" || name === "saved") ok(/Moore/.test(await page.locator(B).innerText()), name + ": not the saved place"); if (name === "saved") await page.screenshot({ path: __dirname + "/bar-saved.png" }); if (name === "orange here, red there") { const x = await page.locator(B).allInnerTexts(); ok(/Moore: Tornado Warning/.test(x[0]) && /Norman: Severe Thunderstorm Warning/.test(x[1]), x.join(" | ")); await page.locator(B).last().scrollIntoViewIfNeeded(); await page.screenshot({ path: __dirname + "/bar-orange.png" }); } if (name === "two") await page.screenshot({ path: __dirname + "/bar-two.png" }); await page.context().close(); }));
    // The page's own bar can't be loaded: then it's said here.
    const s = { alerts: at([tor], []) }; const { page } = await open(b, s, { places: [moore] }); await page.locator(M).waitFor(); await closeIt(page); ok((await bars(page)) === "1,0", "before"); await page.evaluate((m) => document.querySelector(m).removeAttribute("data-red-bar"), M); await page.locator(B).waitFor();
  },
  async "6 a saved place abroad is named as not checked"(b) {
    const s = { abroad: true }; const { page } = await open(b, s, { places: [{ id: "p", name: "Paris, France", lat: 48.857, lon: 2.352 }] }); await openIt(page); await page.getByText("Not checked, because it is outside the United States: Paris, France").waitFor(); await startIt(page);
  },
  async "3 a part of the list that only has the wind doesn't push the tornado away, nor end it; a flood that comes meanwhile is on the result page"(b) {
    const s = {}; const { page } = await open(b, s, { clock: true }); const text = () => page.locator(R).innerText(); const tor = cap("Tornado Warning", { n: 1 });
    await openIt(page); await page.clock.runFor(1500); await startIt(page); s.alerts = () => [tor]; await page.clock.runFor(62_000); await page.locator(R).waitFor();
    s.partial = () => [own("High Wind Warning", 5, 60)]; await page.clock.runFor(125_000); ok(/^This is real/.test(await text()) && /Tornado Warning/.test(await text()), "wind in front: " + (await text()));
    s.partial = () => []; await page.clock.runFor(62_000); ok(/^This is real/.test(await text()) && /Tornado Warning/.test(await text()), "said to be over by a part: " + (await text()));
    s.partial = undefined; s.alerts = () => []; await page.clock.runFor(62_000); ok(/^This was real/.test(await text()), "not over by a whole list");
    await page.clock.runFor(1000); await page.locator(R).getByRole("button", { name: "Close" }).click(); await page.clock.runFor(500); await openIt(page); await page.clock.runFor(1500); await startIt(page);
    const flood = cap("Flood Warning", { n: 7 }); s.alerts = () => [flood]; await page.clock.runFor(70_000); ok(!(await page.locator("[data-real-beside]").count()), "in the middle of the storm"); await page.getByRole("button", { name: n.safe }).click(); await page.clock.runFor(500); await page.getByRole("button", { name: "Finish the practice" }).click(); await page.clock.runFor(500); const x = await page.locator("[data-real-beside]").innerText(); ok(/This is real, and in effect now/.test(x) && /Flood Warning for Norman/.test(x), x);
  },
  async "3 real weather and the exercise's own words: no basement in a flood, nobody out into a blizzard"(b) {
    const s = {}; let { page } = await open(b, s, { clock: true }); const text = () => page.locator(P).innerText();
    await openIt(page); await page.clock.runFor(1500); ok(!(await page.locator("[data-careful]").count()), "careful for nothing"); await startIt(page); ok(/Go to a basement/.test(await text()), "words without a flood");
    const flood = cap("Flood Warning", { n: 7 }); s.alerts = () => [flood]; await page.clock.runFor(62_000); let x = await text(); ok(!/Go to a basement/.test(x) && /not in a basement that can flood/.test(x) && /This part is real/.test(x), "a flood that comes meanwhile: " + x);
    const snow = cap("Blizzard Warning", { n: 8 }); ({ page } = await open(b, { alerts: () => [snow] }, { clock: true })); await openIt(page); await page.clock.runFor(1500); await page.waitForFunction((t) => [...document.querySelectorAll("dialog button")].some((x) => x.textContent === t && !x.disabled), n.start); ok(/Practice only inside your home/.test(await text()), "may start without the sentence"); await page.locator(P).getByText("A mobile home", { exact: true }).click(); await page.getByRole("button", { name: n.start }).click(); const know = page.getByRole("button", { name: "I know where I'd go" }); await know.waitFor(); x = await text(); ok(/Practice only inside your home/.test(x) && /Don't go out today/.test(x) && !/I'm in my safe place/.test(x), "in the practice: " + x.slice(-900));
    await know.click(); await page.clock.runFor(500); ok(/You know where you would go/.test(await page.locator(P + " [aria-live]").textContent()), "spoken"); await page.getByRole("button", { name: "Finish the practice" }).click(); await page.clock.runFor(500); x = await text(); ok(/Practice the way another day, when the weather is safe/.test(x) && !/It took you/.test(x) && /Practice only inside your home/.test(x) && /Blizzard Warning for Norman/.test(x), "the end: " + x);
  },
  async "3 the place moves on while a real warning is shown: it's still heard when that one is over, and a small move changes nothing"(b) {
    const s = {}; const tor = cap("Tornado Warning", { n: 1 }); s.alerts = (lat) => (Math.abs(lat - 35.22) < 0.05 ? [tor] : []); const { page, ctx } = await open(b, s, { clock: true, location: { name: "Norman, Oklahoma", lat: 35.2226, lon: -97.4395, source: "gps" } });
    await ctx.addInitScript(() => { navigator.geolocation.watchPosition = (f) => ((window.fix = (latitude, longitude) => f({ coords: { latitude, longitude, accuracy: 20 }, timestamp: Date.now() })), 1); }); await ctx.route(/reverse|geocod/, (r) => r.abort()); await page.reload();
    await openIt(page); await page.clock.runFor(300); await page.locator(R).waitFor(); await page.locator(R).evaluate((e) => (e.dataset.same = "1"));
    const move = async (lat, lon) => { await page.clock.runFor(61_000); await page.evaluate(([a, o]) => window.fix(a, o), [lat, lon]); await page.waitForTimeout(400); await page.clock.runFor(2000); const at = await page.evaluate(() => JSON.parse(localStorage.getItem("stormcentral:v1")).state.location); console.log("   moved:", JSON.stringify(at)); ok(Math.abs(at.lat - lat) < 0.001, "didn't move"); };
    await move(35.24, -97.45); await page.clock.runFor(62_000); ok((await page.locator(R).getAttribute("data-same")) === "1", "made anew by a small move"); ok(/^This is real/.test(await page.locator(R).innerText()), "over by a small move");
    await move(36.15, -95.99); await page.clock.runFor(125_000); let x = await page.locator(R).innerText(); console.log("   ", x.replace(/\n+/g, " / ").slice(0, 200)); ok(/^This is real/.test(x) && /Tornado Warning/.test(x), "over because the phone moved: " + x);
    s.alerts = () => []; await page.clock.runFor(62_000); x = await page.locator(R).innerText(); ok(/^This was real/.test(x), "never heard that it's over: " + x);
  },
  async "1 on a small phone the button is on the first screen, also with a real flood warning"(b) {
    for (const lang of ["en", "es"]) { const f = cap("Flood Warning", { n: 3 }); const { page } = await open(b, { alerts: () => [f] }, { viewport: { width: 320, height: 568 }, lang }); const m = names[lang]; await page.getByRole("button", { name: m.open }).click(); await page.waitForFunction((t) => [...document.querySelectorAll("dialog button")].some((x) => x.textContent === t && !x.disabled), m.start); await page.getByRole("button", { name: m.start }).click(); const btn = page.getByRole("button", { name: m.safe }); await btn.waitFor(); await page.waitForTimeout(400);
      const box = await btn.boundingBox(), foot = await page.locator(P + " footer").boundingBox(); console.log("  ", lang, "button ends at", Math.round(box.y + box.height), "of", Math.round(foot.y)); ok(box.y + box.height <= foot.y, lang + ": under the edge"); ok((await page.locator("[data-careful]").boundingBox()).y > box.y, "above the button"); await page.screenshot({ path: __dirname + "/small-" + lang + ".png" }); }
  },
  async "3 a warning list that is late or can't be had: it says so, and can't be started before it's here"(b) {
    let free; const gate = new Promise((r) => (free = r)); const s = {}; const { page, ctx } = await open(b, s); await ctx.unroute("https://api.weather.gov/alerts**"); await ctx.route("https://api.weather.gov/alerts**", async (r) => { await gate; await r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, contentType: "application/geo+json", body: JSON.stringify({ type: "FeatureCollection", updated: new Date().toISOString(), features: [cap("Tornado Warning")] }) }).catch(() => {}); });
    await openIt(page); const start = page.getByRole("button", { name: n.start }); await start.waitFor(); await page.waitForTimeout(1500); let x = await page.locator(P).innerText(); ok(/Checking for real warnings/.test(x) && (await start.isDisabled()), "silent while it waits: " + x.slice(-400));
    await page.waitForTimeout(11_000); x = await page.locator(P).innerText(); ok(/couldn't be checked right now|Checking for real warnings/.test(x) && (await start.isDisabled()), "silent when it's late: " + x.slice(-400)); free(); await page.locator(R).waitFor({ timeout: 15_000 }); ok(!(await page.locator(P).count()), "the practice beside a real one");
  },
  async "3 the phone sleeps for 12 minutes and a real warning comes"(b) {
    for (const still of [false, true]) { const s = {}; const { page } = await open(b, s, { clock: true }); await openIt(page); await page.clock.runFor(1500); await page.getByText(n.full).click(); await startIt(page); await page.clock.runFor(5000);
      const tor = cap("Tornado Warning", { n: 4 }); s.alerts = () => [tor];
      // Asleep: no timer runs. One kind of phone lets both clocks go on, the other stops the even one.
      if (still) { const t = await page.evaluate(() => Date.now()); await page.evaluate(() => (window.evenBefore = performance.now())); await page.clock.setSystemTime(t + 12 * 60_000); ok(await page.evaluate(() => performance.now() - window.evenBefore < 60_000), "the even clock jumped too"); } else await page.clock.fastForward(12 * 60_000);
      await page.clock.runFor(1100); const x = await page.locator("dialog").innerText(); ok(/^This is real/.test(x) || /Checking for real warnings|The practice has ended/.test(x), "goes on after 12 minutes without looking: " + x.slice(0, 300)); await page.clock.runFor(1500); await page.locator(R).waitFor({ timeout: 6000 }); ok(!(await page.locator(P).count()), "practice still there"); await page.close(); }
  },
  async "3 the storage is full"(b) {
    const s = {}; const { page, ctx } = await open(b, s, { clock: true }); await ctx.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); }; }); await page.reload();
    await openIt(page); await page.clock.runFor(1500); await startIt(page); await page.clock.runFor(8000); ok(await page.locator(P).count(), "gone"); s.alerts = () => [cap("Tornado Warning", { n: 5 })]; await page.clock.runFor(62_000); await page.locator(R).waitFor(); await page.clock.runFor(1000); await page.locator(R).getByRole("button", { name: "Read the warning" }).click(); await page.waitForURL(URL0 + "/"); await page.clock.runFor(3000); ok(/Tornado Warning/.test(await page.locator("body").innerText()), "not shown"); ok(!page.errors.length, "errors: " + page.errors);
  },
  async "3 our server answers first with a list that lacks the newest warning, the weather service after it"(b) {
    const s = {}; const { page, ctx } = await open(b, s); await ctx.unroute("https://api.weather.gov/alerts**"); await ctx.unroute("**/api/alerts**"); let served = 0;
    await ctx.route("**/api/alerts**", (r) => (/scope=national/.test(r.request().url()) ? r.abort() : (served++, r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ alerts: [], updated: new Date().toISOString(), listChanged: new Date(Date.now() - 120_000).toISOString() }) }))));
    await ctx.route("https://api.weather.gov/alerts**", async (r) => { if (!/point=/.test(r.request().url())) return r.abort(); await new Promise((f) => setTimeout(f, 8000)); await r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, contentType: "application/geo+json", body: JSON.stringify({ type: "FeatureCollection", updated: new Date().toISOString(), features: [cap("Tornado Warning")] }) }).catch(() => {}); });
    await openIt(page); await page.getByRole("button", { name: n.start }).waitFor(); await page.waitForTimeout(5500); ok(served > 0, "our server wasn't asked"); ok(!(await page.locator(R).count()), "too early for this check"); await page.locator(R).waitFor({ timeout: 9000 }); ok(!(await page.locator(P).count()), "practice stays");
  },
  async "3 the connection is lost for 5 minutes in the middle, and a saved place's warning comes meanwhile"(b) {
    const s = {}; const { page } = await open(b, s, { clock: true, places: [moore] }); await openIt(page); await page.clock.runFor(1500); await page.getByText(n.full).click(); await startIt(page);
    s.alerts = (lat) => (lat > 35.3 ? [cap("Tornado Warning", { n: 6 })] : []); s.down = true; await page.context().setOffline(true);
    for (let i = 0; i < 31; i++) { await page.clock.runFor(10_000); await page.waitForTimeout(30); } const x = await page.locator(P).innerText(); ok(/The practice has ended/.test(x) && /can't go on/.test(x), x); ok(!(await page.locator(R).count()), "knows without a connection");
    s.down = false; await page.context().setOffline(false); for (let i = 0; i < 20 && !(await page.locator(R).count()); i++) { await page.clock.runFor(1000); await page.waitForTimeout(100); } const y = await page.locator(R).innerText(); ok(/^This is real/.test(y) && /In effect for Moore: Tornado Warning/.test(y) && !(await page.locator(P).count()), y);
    // Lost for less than that: the practice goes on, and the warning still comes with the connection.
    const s2 = {}; const { page: p2 } = await open(b, s2, { clock: true, places: [moore] }); await openIt(p2); await p2.clock.runFor(1500); await p2.getByText(n.full).click(); await startIt(p2); s2.down = true; await p2.context().setOffline(true); for (let i = 0; i < 18; i++) { await p2.clock.runFor(10_000); await p2.waitForTimeout(20); } ok(await p2.getByRole("button", { name: n.safe }).isVisible(), "ended after 3 minutes");
    s2.alerts = s.alerts; s2.down = false; await p2.context().setOffline(false); for (let i = 0; i < 20 && !(await p2.locator(R).count()); i++) { await p2.clock.runFor(1000); await p2.waitForTimeout(100); } const z = await p2.locator(R).innerText(); ok(/The practice has stopped/.test(z) && /Moore/.test(z), z);
  },
  async "3 a real warning's notification comes up, in another tab or from the service worker: the practice asks at once"(b) {
    for (const how of ["tab", "push"]) {
      const s = {}; const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ["notifications"], locale: "en-US", timezoneId: "America/Chicago" }); const { page } = await open({ newContext: async () => ctx }, s);
      if (how === "push") { await page.evaluate(async () => { /* After the page has set up its own without it. */ await navigator.serviceWorker.ready; const reg = await navigator.serviceWorker.register("/sw.js?push"); while (!/push/.test(reg.active?.scriptURL ?? "") || reg.active.state !== "activated") await new Promise((r) => setTimeout(r, 100)); }); await page.waitForTimeout(1500); }
      await openIt(page); await startIt(page); await page.waitForTimeout(3000); s.alerts = () => [cap("Tornado Warning")]; await page.waitForTimeout(3000); ok(await page.locator(P).count(), how + ": ended before the notification"); const at = Date.now();
      if (how === "push") await ctx.serviceWorkers().find((w) => /push/.test(w.url())).evaluate(() => void self.dispatchEvent(new PushEvent("push", { data: "{}" }))).catch((e) => console.log("  ", e.message.slice(0, 200))); /* The browser here allows no notifications, so it delivers no push itself. */ else { const other = await ctx.newPage(); await other.goto(URL0 + "/news"); await other.evaluate(() => { const c = new BroadcastChannel("stormcentral:warning-told"); c.postMessage(0); c.close(); }); }
      await page.locator(R).waitFor({ timeout: 6000 }); console.log("  ", how, Date.now() - at, "ms"); ok(!(await page.locator(P).count()), how + ": practice stays"); await ctx.close();
    }
  },
  async "3 an old list from our server isn't enough"(b) {
    const s = { old: 240 }; const { page } = await open(b, s); await openIt(page); await page.waitForTimeout(12_500);
    ok(await page.getByRole("button", { name: n.start }).isDisabled(), "may start on a list from 4 minutes ago"); ok(/couldn't be checked right now/.test(await page.locator(P).innerText()), "words");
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
