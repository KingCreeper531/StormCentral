import { chromium, serve, start, seen, place, net } from "./lib.mjs";
const s = await serve(); const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
for (const v of ["new", "old"]) {
  console.log("=====", v);
  { // offline
    const { ctx, page } = await start(b, s.url, v);
    await page.keyboard.type("springfield", { delay: 40 }); await page.waitForTimeout(600);
    await ctx.setOffline(true);
    await page.keyboard.type(" il", { delay: 60 }); await page.waitForTimeout(1500);
    console.log("offline, 'springfield il':", JSON.stringify(await seen(page)));
    await page.keyboard.press("Enter"); await page.waitForTimeout(300);
    console.log(" Enter ->", await place(page));
    await ctx.close();
  }
  { // arrows
    const { ctx, page } = await start(b, s.url, v);
    net.delay = 400;
    await page.keyboard.type("springfield", { delay: 40 }); await page.waitForTimeout(900);
    await page.keyboard.type(" m", { delay: 60 });
    await page.waitForTimeout(150); await page.keyboard.press("ArrowDown"); await page.waitForTimeout(120); await page.keyboard.press("ArrowDown");
    const one = await seen(page); console.log("two arrows:", JSON.stringify(one));
    await page.waitForTimeout(350); console.log("then:", JSON.stringify(await seen(page)));
    await page.keyboard.press("Enter"); await page.waitForTimeout(100); console.log(" Enter ->", await place(page));
    net.delay = 150; await ctx.close();
  }
  { // one letter left
    const { ctx, page } = await start(b, s.url, v);
    await page.keyboard.type("boston", { delay: 40 }); await page.waitForTimeout(600);
    for (let i = 0; i < 5; i++) await page.keyboard.press("Backspace");
    await page.waitForTimeout(500); console.log("one letter:", JSON.stringify(await seen(page)));
    await page.keyboard.press("Enter"); await page.waitForTimeout(100); console.log(" Enter ->", await place(page));
    await ctx.close();
  }
  { // cleared, then typed on without a pause
    const { ctx, page } = await start(b, s.url, v);
    await page.keyboard.type("boston", { delay: 40 }); await page.waitForTimeout(600);
    await page.fill("input", ""); await page.waitForTimeout(400);
    await page.keyboard.type("tuls", { delay: 60 }); console.log("cleared, typing on:", JSON.stringify(await seen(page)));
    await ctx.close();
  }
}
await b.close(); s.close();
