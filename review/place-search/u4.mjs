import { chromium, serve, start, seen, place, net } from "./lib.mjs";
const s = await serve(); const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
const brief = (x) => JSON.stringify({ typed: x.typed, status: x.status, rows: x.rows.slice(0, 4).map((r)=>r.replace(", United States","")), n: x.rows.length });
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
const swap = (page, ms) => page.evaluate((ms) => new Promise((done) => { const l = document.querySelector("#palette-list"); const o = new MutationObserver(() => { o.disconnect(); setTimeout(done, ms); }); o.observe(l, { childList: true, subtree: true }); }), ms);
for (const v of ["new", "old"]) {
  { // paste / voice: all words at once, then Enter at once
    const { ctx, page } = await start(b, s.url, v); await page.fill("input", "Springfield, Illinois"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter"); await page.waitForTimeout(700); console.log(v, "paste, Down, Enter ->", await place(page)); await ctx.close(); }
  { // the mouse is nudged while searching, then Enter
    const { ctx, page } = await start(b, s.url, v); net.delay = 150; await page.mouse.move(640, 260);
    await page.keyboard.type("kansas city", { delay: 60 }); await page.waitForTimeout(500); net.delay = 700; await page.keyboard.type(" ks", { delay: 150 }); await page.waitForTimeout(250); await page.mouse.move(641, 261); const x = await seen(page); await page.waitForTimeout(80); await page.keyboard.press("Enter"); await page.waitForTimeout(1100);
    console.log(v, "nudged:", x.rows.filter((r) => r.startsWith(">")).join() || "(none)", "->", await place(page)); net.delay = 150; await ctx.close(); }
  { // saved place that matches, old rows
    const { ctx, page } = await start(b, s.url, v); await page.evaluate(() => alerts.getState().addPlace({ name: "Springfield, Missouri", lat: 37.2153, lon: -93.2982, country: "US" }));
    await page.keyboard.type("springfield", { delay: 60 }); await page.waitForTimeout(500); net.delay = 800; await page.keyboard.type(" i", { delay: 100 }); await page.waitForTimeout(250); console.log(v, "saved:", brief(await seen(page))); await page.keyboard.press("Enter"); await page.waitForTimeout(1000); console.log("   Enter ->", await place(page)); net.delay = 150; await ctx.close(); }
}
{ // double tap / double click starting 150 ms after the swap
  const { ctx, page } = await start(b, s.url, "new", phone); net.delay = 700; await page.keyboard.type("springfield", { delay: 50 }); await page.waitForTimeout(1000); await page.keyboard.type(" m", { delay: 100 }); await page.waitForTimeout(300);
  const at = await page.locator("[role=option]").nth(2).boundingBox(); await swap(page, 150); await page.touchscreen.tap(at.x + 80, at.y + 20); await page.waitForTimeout(170); await page.touchscreen.tap(at.x + 80, at.y + 20); await page.waitForTimeout(150); console.log("double tap ->", await place(page)); net.delay = 150; await ctx.close(); }
{ // offline Enter, cancel, again, back
  const { ctx, page } = await start(b, s.url, "new"); await page.keyboard.type("portlan", { delay: 60 }); await page.waitForTimeout(500); await ctx.setOffline(true); await page.keyboard.type("d"); await page.waitForTimeout(300); await page.keyboard.press("Enter"); await page.waitForTimeout(200); await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  await page.click("text=open"); await page.keyboard.type("portland", { delay: 60 }); await page.waitForTimeout(400); console.log("again:", brief(await seen(page))); await ctx.setOffline(false); await page.waitForTimeout(700); console.log("  back, no Enter this time ->", await place(page)); await ctx.close(); }
{ // long press with a finger, answer comes meanwhile
  const { ctx, page } = await start(b, s.url, "new", phone); await page.keyboard.type("springfield", { delay: 50 }); await page.waitForTimeout(600); net.delay = 900; await page.keyboard.type(" m", { delay: 100 }); await page.waitForTimeout(400);
  const at = await page.locator("[role=option]").nth(2).boundingBox(); const c = await ctx.newCDPSession(page); await page.evaluate(() => { window.ev = []; for (const n of ["pointerdown", "pointerup", "pointercancel", "contextmenu", "click"]) window.addEventListener(n, () => ev.push(n), true); });
  await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x + 80, y: at.y + 20 }] }); await page.waitForTimeout(1300); await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await page.waitForTimeout(300); console.log("long press ->", await place(page), await page.evaluate(() => ev.join()), brief(await seen(page))); await ctx.close(); }
await b.close(); s.close();
