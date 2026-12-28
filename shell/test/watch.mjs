// @ts-check
/**
 * Out of sight for an hour: does the page keep its time, does it get its answers from the internet, and does a warning that
 * comes at the end still come?
 *   node shell/test/watch.mjs <program> [minutes]
 */
import path from "node:path";
import { check, failures, start, until, wait } from "./lib.mjs";

const program = path.resolve(process.argv[2] ?? "");
const minutes = Number(process.argv[3] ?? 60);
const a = await start({ program, env: { STORM_ASK: "no", STORM_TRAY: "1" }, args: ["--hidden"] });
await until(() => a.say("document.body?.innerText.length > 300 && !!window.stormcentralDesktop"), (t) => t === true, 90);
check((await a.windows()).main?.visible === false, "the window is out of sight", await a.windows());
// As the app's own watcher: a look every minute, and a clock beside it. What the app itself asks for in the meantime is counted.
await a.say(`(window.t = { n: 0, late: 0, worst: 0, looks: 0, failed: 0, asked: {} }, (() => {
  let last = performance.now();
  setInterval(() => { const now = performance.now(), d = now - last; last = now; t.n++; if (d > 2500) t.late++; t.worst = Math.max(t.worst, d); }, 1000);
  setInterval(() => fetch("/manifest.webmanifest?" + Date.now(), { cache: "no-store" }).then(() => t.looks++, () => t.failed++), 60000);
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { const u = new URL(e.name); if (!/alert|warning|nws/i.test(u.href)) return; const k = u.host + u.pathname.slice(0, 40); t.asked[k] = (t.asked[k] || 0) + 1; })).observe({ type: "resource" });
})(), 1)`);
const began = Date.now();
let all = 0, late = 0, worst = 0;
for (let m = 1; m <= minutes && a.ended() === null; m++) {
  await wait(began + m * 60_000 - Date.now());
  const t = await a.say("(() => { const o = { ...t, asked: undefined }; t.n = t.late = t.worst = 0; return o })()");
  all += t.n; late += t.late; worst = Math.max(worst, t.worst);
  if (m % 5 === 0 || t.n < 55) console.log(`${m} min: ${JSON.stringify(t)} ${await a.say("document.visibilityState")}`);
}
const t = await a.say("t");
console.log(`the app asked for warnings itself: ${JSON.stringify(t.asked)}`);
console.log(`## hidden ${minutes} min: ${all} of ${minutes * 60} seconds counted, ${late} late, longest gap ${Math.round(worst)} ms, ${t.looks} looks, ${t.failed} failed`);
check(all > minutes * 60 * 0.97, "the page's clock kept its time", all);
check(worst < 20_000, "without a long gap", worst);
check(t.looks >= minutes - 2, "it looked every minute", t.looks);
check(Object.values(t.asked).reduce((n, x) => n + x, 0) >= minutes / 5, "the app went on asking for warnings", t.asked);
check(!/stands still/.test(a.log()), "the shell never had to load it again");
await a.say(`(window.seen = [], window.n = new Notification("Test", { body: "after an hour", requireInteraction: true }), n.onshow = () => seen.push("show"), n.onerror = () => seen.push("error"), 1)`);
check((await until(() => a.say("seen"), (v) => v.length > 0, 20))[0] === "show", "and a warning still comes");
check((await a.windows()).main?.visible === false, "still out of sight");
console.log(a.log().trim().replace(/^/gm, "  | "));
await a.quit();
process.exit(failures() ? 1 : 0);
