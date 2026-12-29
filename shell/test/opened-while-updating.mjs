// @ts-check
/**
 * Windows: the app is closed with an update waiting, and opened again moments later, while that is put in place. Does it open
 * in the end?   node shell/test/opened-while-updating.mjs <name> <old installer> <folder of the new one> <new version> <seconds...>
 */
import { spawn, spawnSync } from "node:child_process";
import { createReadStream, existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { until, wait } from "./lib.mjs";

const [name = "", old = "", dist = "", next = "", ...after] = process.argv.slice(2);
const home = path.join(process.env.LOCALAPPDATA ?? "", "Programs", "stormcentral-desktop"), exe = path.join(home, "StormCentral.exe"), PORT = 9363;
const data = path.join(process.env.APPDATA ?? "", "StormCentral"), log = path.join(data, "logs", "main.log");
const link = path.join(process.env.APPDATA ?? "", "Microsoft", "Windows", "Start Menu", "Programs", "Storm Central.lnk");
const logged = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
const running = () => spawnSync("tasklist", ["/FI", "IMAGENAME eq StormCentral.exe"], { encoding: "utf8" }).stdout.includes("StormCentral.exe");
http.createServer((q, r) => {
  const f = path.join(dist, path.basename(decodeURIComponent(new URL(q.url ?? "/", "http://x").pathname)));
  if (!existsSync(f)) return void ((r.statusCode = 404), r.end());
  const all = statSync(f).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? "");
  const from = m ? Number(m[1]) : 0, to = m?.[2] ? Number(m[2]) : all - 1;
  r.writeHead(m ? 206 : 200, { "content-length": to - from + 1, ...(m && { "content-range": `bytes ${from}-${to}/${all}` }) });
  createReadStream(f, { start: from, end: to }).pipe(r);
}).listen(8123, "127.0.0.1");
for (const s of after.map(Number)) {
  spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"]);
  await wait(2000);
  rmSync(data, { recursive: true, force: true });
  spawnSync("powershell", ["-NoProfile", "-Command", `Start-Process -Wait -FilePath '${old}' -ArgumentList '/S'`]);
  await wait(2000);
  spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"]);
  writeFileSync(path.join(home, "resources", "app-update.yml"), "provider: generic\nurl: http://127.0.0.1:8123/\nupdaterCacheDirName: stormcentral-desktop-updater\n");
  spawn(exe, [`--remote-debugging-port=${PORT}`], { stdio: "ignore", detached: true });
  const ready = await until(async () => logged(), (l) => /has been downloaded|Update downloaded|update-downloaded|downloaded to/i.test(l), 120);
  await wait(4000);
  const from = ready.length;
  const v = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json());
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  ws.send(JSON.stringify({ id: 1, method: "Browser.close" }));
  await until(async () => running(), (is) => !is, 30);
  const closed = Date.now();
  await wait(s * 1000);
  // As a person opens it: from the start menu.
  const opened = spawnSync("powershell", ["-NoProfile", "-Command", `Start-Process '${link}'`], { encoding: "utf8" });
  // What Windows itself has of the word that it's updating.
  await wait(2500);
  const toast = spawnSync("powershell", ["-NoProfile", "-Command", `[void][Windows.UI.Notifications.ToastNotificationManager,Windows.UI.Notifications,ContentType=WindowsRuntime]; [Windows.UI.Notifications.ToastNotificationManager]::History.GetHistory('io.github.kingcreeper531.stormcentral') | % { ($_.Content.GetElementsByTagName('text') | % { $_.InnerText }) -join ' / ' }; [Windows.UI.Notifications.ToastNotificationManager]::History.Clear('io.github.kingcreeper531.stormcentral')`], { encoding: "utf8" });
  console.log(`## ${name} | the note, as Windows has it: ${toast.stdout.trim() || "none"}${toast.stderr ? " " + toast.stderr.trim().slice(0, 150) : ""}`);
  const there = await until(async () => logged().slice(from).includes(`Storm Central ${next} starting`) && running(), (is) => is, 90);
  const took = Math.round((Date.now() - closed) / 1000);
  await wait(8000);
  console.log(`## ${name} | opened ${s} s after closing | ${there && running() ? `the new version runs ${took} s after closing` : "NOT RUNNING after 90 s"}${opened.stderr ? ` | the start said: ${opened.stderr.trim().split("\n")[0]?.slice(0, 120)}` : ""} | log: ${logged().slice(from).split("\n").filter((l) => /starting|updating:|Install/.test(l)).map((l) => l.slice(11, 19) + l.slice(24, 90)).join(" / ")}`);
}
spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"]);
process.exit(0);
