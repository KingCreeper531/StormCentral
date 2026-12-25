import { chromium, serve, start, seen, place, net } from "./lib.mjs";
const s = await serve(); const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
for (const [how, hold] of [["finger", 1300], ["finger", 450], ["mouse", 1300]]) for (const wait of [400, 800]) {
  const { ctx, page } = await start(b, s.url, "new", how === "finger" ? phone : {}); net.delay = 150; await page.keyboard.type("springfield", { delay: 50 }); await page.waitForTimeout(600); net.delay = 1100; await page.keyboard.type(" m", { delay: 100 }); await page.waitForTimeout(wait);
  const row = page.locator("[role=option]").nth(2); const at = await row.boundingBox(); const was = (await row.innerText()).replace(/\s+/g, " "); const c = await ctx.newCDPSession(page);
  await page.evaluate(() => { window.ev = []; const t0 = performance.now(); for (const n of ["pointerdown", "pointerup", "pointercancel", "contextmenu", "click"]) window.addEventListener(n, (e) => ev.push(n + "@" + Math.round(performance.now() - t0) + ":" + (e.target.closest?.("[role=option]")?.innerText.replace(/\s+/g, " ") ?? e.target.tagName)), true); new MutationObserver(() => ev.push("rows@" + Math.round(performance.now() - t0))).observe(document.querySelector("#palette-list"), { childList: true }); });
  const p = { x: at.x + 80, y: at.y + 20 };
  if (how === "finger") { await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p] }); await page.waitForTimeout(hold); await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
  else { await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(hold); await page.mouse.up(); }
  await page.waitForTimeout(80); console.log(how, hold, "pressed", was, "->", await place(page), "\n   ", (await page.evaluate(() => ev)).join(" | ")); await ctx.close();
}
await b.close(); s.close();
