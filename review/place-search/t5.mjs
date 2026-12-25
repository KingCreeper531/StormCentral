import { chromium, serve, start, seen, place, net } from "./lib.mjs";
const s = await serve(); const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
const brief = (x) => JSON.stringify({ typed: x.typed, status: x.status, rows: x.rows.slice(0, 4), active: x.active });
for (const v of ["new", "old"]) {
  { const { ctx, page } = await start(b, s.url, v);
    net.delay = 500; await page.keyboard.type("jackso", { delay: 60 }); await page.waitForTimeout(900);
    await page.keyboard.type("n"); await page.waitForTimeout(300); console.log(v, "Enter pressed on:", brief(await seen(page)));
    await page.keyboard.press("Enter"); await page.waitForTimeout(600); console.log(" ->", await place(page)); net.delay = 150; await ctx.close(); }
  { const { ctx, page } = await start(b, s.url, v);
    await page.mouse.move(640, 300); await page.keyboard.type("springfield mo", { delay: 60 }); await page.waitForTimeout(700);
    console.log(v, "mouse resting:", brief(await seen(page))); await page.keyboard.press("Enter"); await page.waitForTimeout(300); console.log(" ->", await place(page)); await ctx.close(); }
  { // Offline, search opened again and a list from before: nothing found then
    const { ctx, page } = await start(b, s.url, v);
    await page.evaluate(() => 0); net.delay = 100; await page.keyboard.type("zqxjk", { delay: 60 }); await page.waitForTimeout(6000); console.log(v, brief(await seen(page)));
    await ctx.close(); }
}
for (const v of ["new"]) { // large text on a phone and a small window
  const { ctx, page } = await start(b, s.url, v, { viewport: { width: 360, height: 640 } });
  await page.addStyleTag({ content: "html{font-size:32px!important}" }); await page.keyboard.type("springfield", { delay: 40 }); await page.waitForTimeout(600); await page.screenshot({ path: "large.png" });
  await page.setViewportSize({ width: 1024, height: 600 }); await page.waitForTimeout(300); await page.keyboard.type(" m"); await page.waitForTimeout(160); await page.screenshot({ path: "large-wide.png" }); await ctx.close();
}
await b.close(); s.close();
