// @ts-check
/**
 * Windows without WebView2, as on some older Windows 10 PCs: the installer gets it from Microsoft, and where it can't, the app
 * that's there stays. Takes WebView2 off this PC, so only for a computer that's thrown away.
 *   node shell/test/noview.mjs <old installer.exe> <new installer.exe>
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { check, failures, until, wait } from "./lib.mjs";

const [old = "", next = ""] = process.argv.slice(2).map((f) => path.resolve(f));
const dir = path.join(process.env.LOCALAPPDATA ?? "", "Programs", "stormcentral-desktop"), exe = path.join(dir, "StormCentral.exe");
const isElectron = () => existsSync(path.join(dir, "resources", "app.asar"));
const log = () => readFileSync(path.join(process.env.APPDATA ?? "", "StormCentral", "logs", "main.log"), "utf8");
const KEY = "Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
const has = () => [`HKLM\\SOFTWARE\\WOW6432Node\\${KEY}`, `HKCU\\Software\\${KEY}`].some((k) => /pv\s+REG_SZ\s+[1-9]/.test(spawnSync("reg", ["query", k, "/v", "pv"], { encoding: "utf8" }).stdout));
const clean = () => { spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"]); if (existsSync(exe) && !isElectron()) spawnSync(exe, ["--uninstall", "/S"], { stdio: "ignore" }); };

clean();
await until(async () => existsSync(dir), (is) => !is, 20);
check(spawnSync(old, ["/S"], { stdio: "ignore" }).status === 0 && isElectron(), "the Electron app is there");
const at = "C:\\Program Files (x86)\\Microsoft\\EdgeWebView\\Application";
for (const v of existsSync(at) ? readdirSync(at).filter((v) => /^\d/.test(v)) : []) {
  const r = spawnSync(path.join(at, v, "Installer", "setup.exe"), ["--uninstall", "--msedgewebview", "--system-level", "--force-uninstall"], { stdio: "ignore" });
  console.log(`  WebView2 ${v} taken off: ${r.status}`);
}
await wait(3000);
if (has()) {
  console.log("  WebView2 can't be taken off this PC, so this wasn't tried.");
  process.exit(0);
}

// This one program gets no network.
const rule = "name=storm-noview";
spawnSync("netsh", ["advfirewall", "set", "allprofiles", "state", "on"]);
spawnSync("netsh", ["advfirewall", "firewall", "add", "rule", rule, "dir=out", "action=block", `program=${next}`]);
let r = spawnSync(next, ["--updated", "/S"], { stdio: "ignore" });
check(r.status === 2 && isElectron() && existsSync(exe), "without WebView2 and without a way to get it the Electron app stays", [r.status, log().split("\n").slice(-4)]);
spawnSync("netsh", ["advfirewall", "firewall", "delete", "rule", rule]);
spawnSync("taskkill", ["/F", "/T", "/IM", "StormCentral.exe"]);

const t = Date.now();
r = spawnSync(next, ["--updated", "/S"], { stdio: "ignore" });
check(r.status === 0 && has() && !isElectron(), `the installer gets it from Microsoft (${Math.round((Date.now() - t) / 1000)} s)`, [r.status, log().split("\n").slice(-4)]);
spawnSync("cmd", ["/c", "start", "", exe], { stdio: "ignore" });
check(await until(async () => /the app is loaded/.test(log()), (is) => is, 60), "and the app starts", log().split("\n").slice(-6));
clean();
process.exit(failures() ? 1 : 0);
