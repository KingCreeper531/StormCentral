import { chromium, serve, start, net } from "./lib.mjs";
const s = await serve(); const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
for (const v of ["new", "old"]) for (const h of [844, 420]) {
  const { ctx, page } = await start(b, s.url, v, { viewport: { width: 390, height: h }, hasTouch: true, isMobile: true });
  net.delay = 200; await page.keyboard.type("springfield", { delay: 50 }); await page.waitForTimeout(600);
  await page.evaluate(() => (document.querySelector("#palette-list").scrollTop = 999)); 
  await page.keyboard.type(" m", { delay: 60 }); await page.waitForTimeout(800);
  console.log(v, h, await page.evaluate(() => { const l = document.querySelector("#palette-list"), r = l.getBoundingClientRect(); return { scrollTop: l.scrollTop, seen: [...l.querySelectorAll("[role=option]")].filter((o) => { const q = o.getBoundingClientRect(); return q.top >= r.top - 5 && q.bottom <= r.bottom + 5; }).map((o) => o.innerText.replace(/\s+/g, " ")) }; }));
  await ctx.close();
}
await b.close(); s.close();
