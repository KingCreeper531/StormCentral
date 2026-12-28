// @ts-check
/**
 * Windows: how long an app takes from the start of its program until its window is there and until its page has drawn
 * something: six warm starts, the first not counted.   node shell/test/start.mjs <name> <program>
 */
import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import { until, wait } from "./lib.mjs";

const [name = "", program = ""] = process.argv.slice(2);
const exe = path.resolve(program), PORT = 9381;
process.env.STORM_BROWSER_ARGS = `--remote-debugging-port=${PORT}`;
const ps = (/** @type {string} */ c) => execFileSync("powershell", ["-NoProfile", "-Command", c], { encoding: "utf8" }).trim();
/** @type {[number, number][]} */
const all = [];
for (let i = 0; i < 6; i++) {
  const [at = 0, window = 0, pid = 0] = ps(`$t=[Diagnostics.Stopwatch]::StartNew(); $at=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds(); $p = Start-Process '${exe}' -ArgumentList '--remote-debugging-port=${PORT}' -PassThru; while (-not (Get-Process StormCentral -EA 0 | ? { $_.MainWindowHandle -ne 0 })) { Start-Sleep -Milliseconds 15 }; "$at $($t.ElapsedMilliseconds) $($p.Id)"`).split(" ").map(Number);
  const page = await until(() => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ t) => t.type === "page" && t.url.startsWith("https://app."))).catch(() => null), (t) => t, 60);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  const ask = () => new Promise((ok) => { ws.onmessage = (e) => ok(JSON.parse(String(e.data)).result?.result?.value); ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { returnByValue: true, expression: "(() => { const p = performance.getEntriesByName('first-contentful-paint')[0]; return p ? performance.timeOrigin + p.startTime : 0 })()" } })); });
  const drawn = Number(await until(ask, (t) => t, 30));
  if (i) all.push([window, Math.round(drawn - at)]);
  await wait(4000);
  ws.close();
  // As at the end of a day: closed the soft way first.
  spawnSync("taskkill", ["/T", "/PID", String(pid)], { stdio: "ignore" });
  await wait(1500);
  spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"], { stdio: "ignore" });
  await wait(3000);
}
const middle = (/** @type {0 | 1} */ n) => all.map((a) => a[n]).sort((a, b) => a - b)[2];
console.log(`## ${name} | window after ${middle(0)} ms, page after ${middle(1)} ms, the middle of ${JSON.stringify(all)}`);
process.exit(0);
