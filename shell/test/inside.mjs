// @ts-check
/**
 * Windows: what the memory of the app's open Radar window consists of, by the browser's own account (memory-infra), as it is
 * after some minutes and after its rubbish was collected.   node shell/test/inside.mjs <program> [minutes]
 */
import { spawn, spawnSync } from "node:child_process";
import { until, wait } from "./lib.mjs";

const [program = "", minutes = "8"] = process.argv.slice(2);
const PORT = 9366, SITE = "https://app.stormcentralwx.com";
const start = () => spawn(program, [`--remote-debugging-port=${PORT}`], { stdio: "ignore" });
const page = () => until(() => fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.find((/** @type {any} */ t) => t.type === "page" && t.url.startsWith(SITE))).catch(() => null), (t) => t, 90);
/** @param {string} url */
async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((ok) => (ws.onopen = ok));
  let n = 0;
  const events = /** @type {any[]} */ ([]);
  const waits = new Map();
  ws.addEventListener("message", (e) => { const m = JSON.parse(String(e.data)); if (!m.id) return void events.push(m); waits.get(m.id)?.(m.result ?? m); waits.delete(m.id); });
  return { events, close: () => ws.close(), send: (/** @type {string} */ method, /** @type {object} */ params = {}, /** @type {string} */ sessionId = "") => new Promise((ok) => { const id = ++n; waits.set(id, ok); ws.send(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) })); setTimeout(() => ok(undefined), 60_000); }) };
}
let child = start();
let t = await page(), c = await connect(t.webSocketDebuggerUrl);
const say = async (/** @type {string} */ expression) => /** @type {any} */ (await c.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }))?.result?.value;
await until(() => say(`!!localStorage.getItem("stormcentral:v1")`), (v) => v, 40);
await wait(4000);
await say(`(() => { const s = JSON.parse(localStorage.getItem("stormcentral:v1")); s.state.mode = "severe"; s.state.location = { lat: 36.154, lon: -95.9928, name: "Tulsa, OK", source: "search", country: "US" }; s.state.placeAsked = true; localStorage.setItem("stormcentral:v1", JSON.stringify(s)); location.href = "/?mode=severe"; })()`);
await wait(Number(minutes) * 60_000);
c.close();
const v = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json());
const b = await connect(v.webSocketDebuggerUrl);
const MB = (/** @type {number} */ n) => Math.round(n / 104857.6) / 10;
/** @param {string} what */
async function dump(what) {
  b.events.length = 0;
  await b.send("Tracing.start", { traceConfig: { includedCategories: ["disabled-by-default-memory-infra"], excludedCategories: ["*"], memoryDumpConfig: { triggers: [] } }, transferMode: "ReportEvents" });
  await wait(1000);
  await b.send("Tracing.requestMemoryDump", { levelOfDetail: "detailed" });
  await wait(2000);
  await b.send("Tracing.end");
  await until(async () => b.events.some((e) => e.method === "Tracing.tracingComplete"), (is) => is, 60);
  const all = b.events.filter((e) => e.method === "Tracing.dataCollected").flatMap((e) => e.params.value);
  const names = new Map(all.filter((e) => e.name === "process_name").map((e) => [e.pid, e.args.name]));
  for (const pid of new Set(all.filter((e) => e.ph === "v" || e.ph === "V").map((e) => e.pid))) {
    /** @type {Record<string, any>} */
    const parts = Object.assign({}, ...all.filter((e) => e.pid === pid && (e.ph === "v" || e.ph === "V")).map((e) => e.args.dumps?.allocators ?? {}));
    const size = (/** @type {string} */ k, a = "size") => parseInt(parts[k]?.attrs?.[a]?.value ?? "0", 16);
    const depth = (/** @type {number} */ d, min = 1) => Object.keys(parts).filter((k) => k.split("/").length === d && size(k) > min * 1048576 && !k.startsWith("global/")).sort((x, y) => size(y) - size(x)).map((k) => `${k} ${MB(size(k))}`);
    console.log(`## ${what} | ${names.get(pid) ?? pid}: ${depth(1).join(", ")}`);
    if (names.get(pid) === "Renderer") {
      console.log(`## ${what} |   heaps: ${Object.keys(parts).filter((k) => /^v8\/(main|workers)(\/[^/]*)?\/heap$|^v8\/[^/]*\/[^/]*$/.test(k) && size(k) > 1048576).map((k) => `${k} ${MB(size(k))}${parts[k].attrs.allocated_objects_size ? ` (in use ${MB(size(k, "allocated_objects_size"))})` : ""}`).join(", ")}`);
      console.log(`## ${what} |   two deep: ${depth(2, 1.5).slice(0, 24).join(", ")}`);
      console.log(`## ${what} |   three deep: ${depth(3, 2).slice(0, 24).join(", ")}`);
    }
    if (names.get(pid) === "GPU Process") console.log(`## ${what} |   two deep: ${depth(2, 1).slice(0, 14).join(", ")} | three: ${depth(3, 1.5).slice(0, 12).join(", ")}`);
  }
}
await dump("after some minutes");
// Of the page and of each of its workers.
const { targetInfos = [] } = /** @type {any} */ (await b.send("Target.getTargets", { filter: [{}] })) ?? {};
const mine = targetInfos.filter((/** @type {any} */ x) => /page|worker/.test(x.type));
console.log(`## ${mine.length} pages and workers: ${mine.map((/** @type {any} */ x) => `${x.type} ${x.url.split("/").pop().slice(0, 50)}`).join(", ")}`);
for (const x of mine) {
  const { sessionId } = /** @type {any} */ (await b.send("Target.attachToTarget", { targetId: x.targetId, flatten: true })) ?? {};
  if (!sessionId) continue;
  const heap = async () => MB((/** @type {any} */ (await b.send("Runtime.getHeapUsage", {}, sessionId)))?.usedSize ?? 0);
  const before = await heap();
  await b.send("HeapProfiler.collectGarbage", {}, sessionId);
  console.log(`## ${x.type} ${x.url.split("/").pop().slice(0, 50)}: ${before} MB, after collecting ${await heap()}`);
  if (x.type === "page") {
    b.events.length = 0;
    await b.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sessionId);
    await wait(2000);
    for (const w of b.events.filter((e) => e.method === "Target.attachedToTarget")) {
      const s = w.params.sessionId, h = async () => MB((/** @type {any} */ (await b.send("Runtime.getHeapUsage", {}, s)))?.usedSize ?? 0), was = await h();
      await b.send("HeapProfiler.collectGarbage", {}, s);
      console.log(`##   its ${w.params.targetInfo.type} ${w.params.targetInfo.title.split("/").pop().slice(0, 60)}: ${was} MB, after collecting ${await h()}`);
    }
  }
}
await wait(5000);
await dump("after collecting");
spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)]);
process.exit(0);
