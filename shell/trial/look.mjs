// Mac: is a WebGL canvas really on the screen? The trial's web view, Safari and Electron beside each other.
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
const here = import.meta.dirname, wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const server = http.createServer((q, r) => { r.setHeader("content-type", "text/html"); r.end(readFileSync(path.join(here, "spin.html"))); }).listen(8090, "127.0.0.1");
writeFileSync("/tmp/nothing.js", "");
const shot = (name) => { try { execFileSync("screencapture", ["-x", "-t", "png", "/tmp/s.png"]); execFileSync("sips", ["-Z", "640", "-s", "format", "jpeg", "-s", "formatOptions", "50", "/tmp/s.png", "--out", "/tmp/s.jpg"]); console.log(`##PICTURE look ${name} data:image/jpeg;base64,${readFileSync("/tmp/s.jpg").toString("base64")}`); } catch (e) { console.log(`no picture ${name}: ${e}`); } };
const map = "https://app.stormcentralwx.com/?mode=severe&lat=39.95&lon=-105.35&name=Boulder";
for (const [name, url, ms] of [["spin", "http://127.0.0.1:8090/", 6000], ["map", map, 25000]]) {
  const c = spawn("target/release/trial", [url, "/tmp/said.txt", "/tmp/nothing.js", "/tmp/data"], { stdio: "ignore" });
  await wait(ms); shot(`webview-${name}`); await wait(1500); shot(`webview-${name}-again`); c.kill("SIGKILL"); await wait(1500);
  execFileSync("open", ["-a", "Safari", url]); await wait(ms); shot(`safari-${name}`); execFileSync("osascript", ["-e", 'quit app "Safari"']); await wait(2000);
}
server.close();
process.exit(0);
