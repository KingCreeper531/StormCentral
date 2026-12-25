import { chromium, serve, start, seen, place, net } from "./lib.mjs";
const s = await serve(); const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
const brief = (x) => JSON.stringify({ typed: x.typed, status: x.status, rows: x.rows.slice(0, 3) });
{ // no pointerup ever comes (a context menu on a Mac)
  const { ctx, page } = await start(b, s.url);
  await page.keyboard.type("boston", { delay: 40 }); await page.waitForTimeout(600);
  const r = await page.locator("[role=option]").first().boundingBox();
  await page.mouse.move(r.x + 50, r.y + 10); await page.mouse.down({ button: "right" }); await page.waitForTimeout(200);
  await page.focus("input"); await page.fill("input", ""); await page.keyboard.type("tulsa", { delay: 50 }); await page.waitForTimeout(700);
  console.log("no pointerup, then tulsa:", brief(await seen(page)));
  await page.keyboard.press("Enter"); await page.waitForTimeout(400); console.log(" Enter ->", await place(page));
  await ctx.close();
}
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
for (const v of ["new", "old"]) { // the finger comes down just after the exchange
  const { ctx, page } = await start(b, s.url, v, phone);
  net.delay = 700;
  await page.keyboard.type("springfield", { delay: 50 }); await page.waitForTimeout(1000);
  await page.keyboard.type(" m", { delay: 100 });
  await page.waitForTimeout(500); const row = page.locator("[role=option]").nth(2);
  const at = (await row.count()) ? await row.boundingBox() : null;
  console.log(v, "seen while waiting:", brief(await seen(page)));
  if (at) { await page.waitForTimeout(450); await page.touchscreen.tap(at.x + 80, at.y + at.height / 2); await page.waitForTimeout(200); console.log(" tapped where Massachusetts stood ->", await place(page)); }
  net.delay = 150; await ctx.close();
}
for (const v of ["new", "old"]) { // phone: where it says something, with a saved place that matches
  const { ctx, page } = await start(b, s.url, v, phone);
  await page.evaluate(() => alerts.getState().addPlace({ name: "Springfield, Missouri", lat: 37.2, lon: -93.3 }));
  net.fail = true;
  await page.keyboard.type("springfield", { delay: 50 });
  const t0 = Date.now(); let last = "";
  for (let i = 0; i < 260; i++) { const x = await seen(page); if (x.status !== last) { last = x.status; const p = await page.evaluate(() => { const r = document.querySelector("[role=dialog] [role=status]").getBoundingClientRect(); return `${Math.round(r.top)}..${Math.round(r.bottom)}`; }); console.log(v, ((Date.now() - t0) / 1000).toFixed(1) + " s", JSON.stringify(x.status), "at y", p, "of 844; rows", x.rows.length); } if (/work/.test(last)) break; await page.waitForTimeout(100); }
  await page.screenshot({ path: `phone-${v}.png` });
  net.fail = false; await ctx.close();
}
await b.close(); s.close();
