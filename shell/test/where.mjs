// @ts-check
/**
 * What a page of the app hears when it asks where this computer is, by how Windows' own switches for that stand.
 * Changes them, so only for a computer that's thrown away.   node shell/test/where.mjs <name> <program> [times]
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { until, wait } from "./lib.mjs";

const [name = "", program = "", times = "3"] = process.argv.slice(2);
const PORT = 9371, KEY = "Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\location";
const log = path.join(process.env.APPDATA ?? "", "StormCentral", "logs", "main.log");
const get = (/** @type {string} */ k) => /Value\s+REG_SZ\s+(\w+)/.exec(spawnSync("reg", ["query", k, "/v", "Value"], { encoding: "utf8" }).stdout ?? "")?.[1] ?? "not set";
const set = (/** @type {string} */ k, /** @type {string} */ v) => spawnSync("reg", ["add", k, "/v", "Value", "/t", "REG_SZ", "/d", v, "/f"], { stdio: "ignore" });
const all = { computer: `HKLM\\${KEY}`, person: `HKCU\\${KEY}`, desktopApps: `HKCU\\${KEY}\\NonPackaged` };
/** @type {[string, Record<string, string>][]} */
const states = [
  ["as this Windows comes", {}],
  ["off for desktop apps", { computer: "Allow", person: "Allow", desktopApps: "Deny" }],
  ["off for this person", { computer: "Allow", person: "Deny", desktopApps: "Allow" }],
  ["off for the computer", { computer: "Deny", person: "Allow", desktopApps: "Allow" }],
  ["all on", { computer: "Allow", person: "Allow", desktopApps: "Allow" }],
];
async function ask() {
  const from = existsSync(log) ? readFileSync(log, "utf8").length : 0;
  const child = spawn(program, [`--remote-debugging-port=${PORT}`], { stdio: "ignore", env: { ...process.env, STORM_BROWSER_ARGS: `--remote-debugging-port=${PORT}` } });
  const t = await until(() => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ x) => x.type === "page" && x.url.startsWith("https://app."))).catch(() => null), (x) => x, 60);
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((ok) => (ws.onopen = ok));
  await wait(3000);
  const answer = await new Promise((ok) => {
    ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.id === 1) ok(m.result?.result?.value); };
    setTimeout(() => ok("nothing within 25 s"), 25_000);
    const js = `navigator.permissions.query({ name: "geolocation" }).then((before) => { const at = Date.now(), was = before.state; return new Promise((ok) => navigator.geolocation.getCurrentPosition((p) => ok("a place, within " + Math.round(p.coords.accuracy) + " m"), (e) => ok("code " + e.code + " " + JSON.stringify(e.message)), { timeout: 15000 })).then((a) => a + " after " + (Date.now() - at) + " ms; the page's permission was " + was + ", now " + before.state); })`;
    ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: js, awaitPromise: true, returnByValue: true } }));
  });
  // As a person asks: the button, and what stands there afterwards.
  const seen = await new Promise((ok) => {
    ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); if (m.id === 2) ok(m.result?.result?.value ?? JSON.stringify(m)); };
    setTimeout(() => ok("no answer"), 40_000);
    const js = `(async () => { const box = () => document.querySelector("section[aria-labelledby]:has([role=status])"); for (let i = 0; i < 40 && !box(); i++) await new Promise((r) => setTimeout(r, 500)); const press = [...(box()?.querySelectorAll("button") ?? [])].find((b) => /Use my location/.test(b.textContent)); if (!press) return "the question isn't there"; press.click(); let said = ""; for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 500)); if (!box()) return "the question went away, the place is " + JSON.parse(localStorage.getItem("stormcentral:v1")).state.location.source; said = box().querySelector("[role=status]").textContent; if (said && !/Finding/.test(said)) break; } return JSON.stringify(said) + ", buttons: " + [...box().querySelectorAll("button")].map((b) => b.textContent.trim()).filter(Boolean).slice(0, 3).join(" / ") + (document.querySelector("[role=dialog]") ? ", the search is open" : ""); })()`;
    ws.send(JSON.stringify({ id: 2, method: "Runtime.evaluate", params: { expression: js, awaitPromise: true, returnByValue: true } }));
  });
  spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)], { stdio: "ignore" });
  spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"], { stdio: "ignore" });
  await wait(2500);
  const said = existsSync(log) ? readFileSync(log, "utf8").slice(from).split("\n").filter((l) => /permission/.test(l)).map((l) => l.slice(25)) : [];
  return `${answer}${/isn't there/.test(seen) ? "" : ` | pressed: ${seen}`}${said.length ? ` [the shell: ${said.join("; ")}]` : ""}`;
}
console.log(ps());
function ps() { return `${name}: location service ${/STATE\s+:\s+\d+\s+(\w+)/.exec(spawnSync("sc", ["query", "lfsvc"], { encoding: "utf8" }).stdout ?? "")?.[1] ?? "?"}`; }
for (const [what, values] of states) {
  for (const [k, v] of Object.entries(values)) set(all[/** @type {keyof typeof all} */ (k)], v);
  console.log(`\n${name}, ${what}: ${Object.entries(all).map(([k, p]) => `${k} ${get(p)}`).join(", ")}`);
  for (let i = 0; i < Number(times); i++) console.log(`## ${name} | ${what} | ${await ask()}`);
}
process.exit(0);
