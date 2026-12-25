import { chromium, serve, start, seen, place, net } from "./lib.mjs";
const s = await serve(); const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
const brief = (x) => JSON.stringify({ typed: x.typed, status: x.status, rows: x.rows.slice(0, 5).map((r)=>r.replace(", United States","")), n: x.rows.length, active: x.active });
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
for (const v of ["new", "old"]) {
  console.log("=====", v);
  { // Enter while the answer takes 3 s, then arrows
    const { ctx, page } = await start(b, s.url, v);
    net.delay = 200; await page.keyboard.type("portlan", { delay: 60 }); await page.waitForTimeout(700); console.log("rows:", brief(await seen(page)));
    net.delay = 3000; await page.keyboard.type("d"); await page.waitForTimeout(400); await page.keyboard.press("Enter"); await page.waitForTimeout(700);
    console.log("after Enter:", brief(await seen(page)), await place(page));
    await page.keyboard.press("ArrowDown"); await page.waitForTimeout(400); await page.keyboard.press("ArrowDown"); await page.waitForTimeout(700);
    console.log("two arrows:", brief(await seen(page)));
    await page.waitForTimeout(1300); console.log(" without another key ->", await place(page), "focus", await page.evaluate(() => document.activeElement.outerHTML.slice(0, 60)));
    await page.keyboard.press("Enter"); await page.waitForTimeout(400); console.log(" Enter ->", await place(page));
    net.delay = 150; await ctx.close();
  }
  { // same without a connection
    const { ctx, page } = await start(b, s.url, v);
    net.delay = 200; await page.keyboard.type("portlan", { delay: 60 }); await page.waitForTimeout(700);
    await ctx.setOffline(true); await page.keyboard.type("d"); await page.waitForTimeout(400); await page.keyboard.press("Enter"); await page.waitForTimeout(500);
    console.log("offline Enter:", brief(await seen(page)));
    await page.keyboard.press("ArrowDown"); await page.waitForTimeout(300); await page.keyboard.press("ArrowDown"); await page.waitForTimeout(300); 
    console.log("arrows:", brief(await seen(page))); await ctx.setOffline(false); await page.waitForTimeout(800); console.log(" back online ->", await place(page));
    await ctx.close();
  }
  { // Enter, then a finger on a row when the answer comes
    const { ctx, page } = await start(b, s.url, v, phone);
    net.delay = 200; await page.keyboard.type("portlan", { delay: 60 }); await page.waitForTimeout(700);
    net.delay = 1500; await page.keyboard.type("d"); await page.waitForTimeout(300); await page.keyboard.press("Enter"); await page.waitForTimeout(500);
    const r = page.locator("[role=option]").nth(1); if (await r.count()) { const at = await r.boundingBox(); const c = await ctx.newCDPSession(page); console.log("row pressed:", await r.innerText());
      await page.waitForTimeout(750); await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: at.x + 80, y: at.y + 20 }] }); await page.waitForTimeout(400); await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await page.waitForTimeout(400); console.log(" ->", await place(page)); }
    net.delay = 150; await ctx.close();
  }
  { // frozen after arrows, words complete
    const { ctx, page } = await start(b, s.url, v);
    net.delay = 200; await page.keyboard.type("georgetown", { delay: 60 }); await page.waitForTimeout(700); console.log("rows:", JSON.stringify((await seen(page)).rows));
    net.delay = 3000; await page.keyboard.type(" delaware", { delay: 100 }); await page.waitForTimeout(500); await page.keyboard.press("ArrowDown"); await page.waitForTimeout(4000);
    console.log("5 s later:", JSON.stringify(await seen(page)));
    net.delay = 150; await ctx.close();
  }
}
await b.close(); s.close();
