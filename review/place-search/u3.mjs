import { chromium, serve, start, seen, place, net } from "./lib.mjs";
const s = await serve(); const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell" });
for (const v of ["new", "old"]) for (const [word, per, delay, down, enter] of [["jackson", 180, 100, 150, 120], ["jackson", 180, 100, 60, 100], ["jackson", 180, 300, 250, 150], ["jackson", 250, 100, 180, 150], ["jackson", 180, 100, 350, 150], ["springfield mi", 180, 100, 150, 120], ["springfield mi", 180, 1500, 400, 300]]) {
  const { ctx, page } = await start(b, s.url, v); net.delay = delay;
  const cut = word.length - (delay > 1000 ? 3 : 0); // on the slow one with a pause after the town
  await page.keyboard.type(word.slice(0, cut), { delay: per }); if (cut < word.length) { await page.waitForTimeout(delay + 400); await page.keyboard.type(word.slice(cut), { delay: per }); }
  await page.waitForTimeout(Math.max(0, down - per)); await page.keyboard.press("ArrowDown"); const x = await seen(page); await page.waitForTimeout(enter); await page.keyboard.press("Enter"); await page.waitForTimeout(delay + 400);
  console.log(v, `"${word}" ${per} ms a letter, answer ${delay} ms, Down after ${Math.max(per, down)}, Enter ${enter} later:`, x.rows.find((r) => r.startsWith(">")) ?? "(none marked)", "->", await place(page));
  net.delay = 150; await ctx.close();
}
await b.close(); s.close();
