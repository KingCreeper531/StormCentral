import { chromium, serve, start, seen, place, net } from "./lib.mjs";
const s = await serve(); const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
const brief = (x) => JSON.stringify({ typed: x.typed, status: x.status, rows: x.rows.slice(0, 5).map((r)=>r.replace(", United States","")), n: x.rows.length, active: x.active });
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 };
const v = "new";
{ // online, 2.2 s answers: Enter, then arrows to Portland, Maine
  const { ctx, page } = await start(b, s.url, v);
  net.delay = 200; await page.keyboard.type("portlan", { delay: 60 }); await page.waitForTimeout(700);
  net.delay = 2200; await page.keyboard.type("d"); await page.waitForTimeout(300); await page.keyboard.press("Enter"); await page.waitForTimeout(800);
  for (let i = 0; i < 3; i++) { await page.keyboard.press("ArrowDown"); await page.waitForTimeout(250); }
  console.log("A three arrows:", brief(await seen(page)));
  await page.waitForTimeout(900); console.log("  no more key ->", await place(page));
  await page.keyboard.press("Enter"); await page.waitForTimeout(400); console.log("  their Enter ->", await place(page));
  net.delay = 150; await ctx.close();
}
{ // the freeze
  const { ctx, page } = await start(b, s.url, v);
  net.delay = 200; await page.keyboard.type("springfield", { delay: 60 }); await page.waitForTimeout(700);
  net.delay = 1500; await page.keyboard.type(" michigan", { delay: 90 }); await page.waitForTimeout(400); await page.keyboard.press("ArrowDown"); await page.waitForTimeout(3000);
  console.log("B frozen:", JSON.stringify(await seen(page)));
  console.log("  in the cache:", await page.evaluate(() => client.getQueriesData({ queryKey: ["geocode", "springfield michigan"] }).map(([, d]) => d?.map((p) => p.name + ", " + p.region))));
  net.delay = 150; await ctx.close();
}
for (const after of [150, 330, 450, 600]) { // the finger lands this long after the rows changed
  const { ctx, page } = await start(b, s.url, v, phone);
  net.delay = 700; await page.keyboard.type("springfield", { delay: 50 }); await page.waitForTimeout(1000);
  await page.keyboard.type(" m", { delay: 100 }); await page.waitForTimeout(300);
  const at = await page.locator("[role=option]").nth(2).boundingBox(); const was = await page.locator("[role=option]").nth(2).innerText();
  await page.evaluate((ms) => new Promise((done) => { const l = document.querySelector("#palette-list"); const o = new MutationObserver(() => { o.disconnect(); setTimeout(done, ms); }); o.observe(l, { childList: true, subtree: true }); }), after);
  await page.touchscreen.tap(at.x + 80, at.y + at.height / 2); await page.waitForTimeout(120);
  const x = await seen(page); console.log("C tap", after, "ms after; stood there:", was.replace(/\s+/g, " "), "->", await place(page), "| marked:", x.rows.filter((r) => r.startsWith(">")).join());
  net.delay = 150; await ctx.close();
}
for (const [lang, big] of [["en", false], ["en", true], ["es", true]]) { // rows moved by the message
  const { ctx, page } = await start(b, s.url, v, { ...phone, viewport: { width: 360, height: 740 } });
  await page.evaluate((l) => app.setState({ language: l }), lang); if (big) await page.addStyleTag({ content: "html{font-size:32px!important}" });
  net.delay = 200; await page.keyboard.type("springfield", { delay: 50 }); await page.waitForTimeout(600);
  const y = () => page.evaluate(() => { const o = [...document.querySelectorAll("[role=option]")].slice(0, 3).map((e) => Math.round(e.getBoundingClientRect().top)); return JSON.stringify([document.querySelector("[role=dialog] [role=status]").textContent, o, Math.round(document.querySelector("[role=option]").getBoundingClientRect().height)]); });
  console.log("D", lang, big, await y()); await ctx.setOffline(true); await page.keyboard.type(" m", { delay: 60 }); await page.waitForTimeout(500); console.log("   offline", await y());
  net.delay = 900; await ctx.setOffline(false); await page.waitForTimeout(250); console.log("   back", await y()); await page.screenshot({ path: `d-${lang}-${big}.png` });
  net.delay = 150; await ctx.close();
}
await b.close(); s.close();
