// @ts-check
/**
 * Mac: whether the app goes on while its box about a new version is up: started out of sight, as at login, with a real newer
 * version on GitHub.   node shell/test/mac-box.mjs <name> <the .app>
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { until, wait } from "./lib.mjs";

const [name = "", app = ""] = process.argv.slice(2);
const PORT = 9368, home = process.env.HOME ?? "", log = path.join(home, "Library/Logs/StormCentral/main.log");
const logged = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
rmSync(path.join(home, "Library/Application Support/StormCentral"), { recursive: true, force: true });
rmSync(log, { force: true });
const child = spawn(path.join(app, "Contents/MacOS/StormCentral"), ["--hidden", `--remote-debugging-port=${PORT}`], { stdio: "ignore", env: { ...process.env, STORMCENTRAL_REST_AFTER_MS: "5000" } });
const alive = () => fetch(`http://127.0.0.1:${PORT}/json/version`, { signal: AbortSignal.timeout(4000) }).then((r) => r.ok, () => false);
const osa = (/** @type {string} */ s) => { const r = spawnSync("osascript", ["-e", `tell application "System Events" to tell (first process whose unix id is ${child.pid})\n${s}\nend tell`], { encoding: "utf8", timeout: 30_000 }); return (r.stdout || r.stderr).trim().slice(0, 300); };
const windows = () => osa(`set out to ""\nrepeat with w in windows\nset out to out & "[" & (subrole of w) & ", " & (count of sheets of w) & " sheets: "\nrepeat with e in (entire contents of w)\ntry\nif role of e is "AXStaticText" then set out to out & (value of e) & " / "\nend try\nend repeat\nset out to out & "]"\nend repeat\nreturn out`);
const say = (/** @type {string} */ what) => console.log(`## ${name} | ${what}`);
const answers = async (/** @type {number} */ n) => { let yes = 0; for (let i = 0; i < n; i++) { if (await alive()) yes++; await wait(5000); } return `answers ${yes} of ${n} times in about ${n * 5} s`; };

await until(async () => /updates: [\d.]+ is available|check failed/.test(logged()), (is) => is, 60);
say(`log: ${logged().split("\n").filter((l) => /updates:/.test(l)).map((l) => l.slice(25)).join(" / ")}`);
say(`out of sight: ${await answers(12)}; windows: ${windows() || "none"}`);
say(`the page put away: ${/page is put away/.test(logged())}`);
if (!(await alive())) {
  say(`pressing Later: ${osa(`click (first button of window 1 whose name is "Later")\nreturn "pressed"`)}`);
  await wait(3000);
  say(`after that: ${await answers(8)}; the page put away: ${/page is put away/.test(logged())}`);
}
spawnSync(path.join(app, "Contents/MacOS/StormCentral"), [], { stdio: "ignore", timeout: 15_000 });
await wait(12_000);
say(`opened: windows: ${windows() || "none"}`);
say(`with that: ${await answers(6)}`);
child.kill("SIGKILL");
process.exit(0);
