// @ts-check
/**
 * Windows: the largest kinds of objects in the page of the app's open Radar window after some minutes, and who holds them.
 *   node shell/test/kinds.mjs <program> [minutes]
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
await c.send("HeapProfiler.collectGarbage");
await c.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
await wait(1000);
const { snapshot: { meta }, nodes, edges, strings } = JSON.parse(c.events.filter((/** @type {any} */ e) => e.method === "HeapProfiler.addHeapSnapshotChunk").map((/** @type {any} */ e) => e.params.chunk).join(""));
const N = meta.node_fields.length, E = meta.edge_fields.length, at = (/** @type {string} */ k) => meta.node_fields.indexOf(k), of = (/** @type {string} */ k) => meta.edge_fields.indexOf(k);
const TYPES = meta.node_types[0], EDGES = meta.edge_types[0], count = nodes.length / N;
const size = (/** @type {number} */ n) => nodes[n * N + at("self_size")], type = (/** @type {number} */ n) => TYPES[nodes[n * N + at("type")]], label = (/** @type {number} */ n) => String(strings[nodes[n * N + at("name")]]).replace(/\s+/g, " ").slice(0, 60);
const MB = (/** @type {number} */ x) => (x / 1048576).toFixed(1);
let all = 0;
/** @type {Map<string, [number, number]>} */
const kinds = new Map(), types = new Map();
const first = new Uint32Array(count + 1);
for (let n = 0; n < count; n++) {
  first[n + 1] = (first[n] ?? 0) + nodes[n * N + at("edge_count")];
  all += size(n);
  const add = (/** @type {Map<string, [number, number]>} */ m, /** @type {string} */ k) => { const x = m.get(k) ?? [0, 0]; x[0] += size(n); x[1]++; m.set(k, x); };
  add(types, type(n));
  add(kinds, /string/.test(type(n)) ? `(${type(n)})` : type(n) === "code" ? "(code)" : `${type(n)} ${label(n)}`);
}
console.log(`## ${count} objects, ${MB(all)} MB`);
const list = (/** @type {Map<string, [number, number]>} */ m, /** @type {number} */ most) => [...m].sort((x, y) => y[1][0] - x[1][0]).slice(0, most).map(([k, [s, n]]) => `${k}: ${MB(s)} MB in ${n}`);
console.log(`## by type | ${list(types, 14).join(" | ")}`);
for (const l of list(kinds, 28)) console.log(`## kind | ${l}`);
// Each object belongs to whoever reaches it on the shortest way; what hangs on one is what goes with it, roughly.
const parent = new Int32Array(count).fill(-1), by = new Array(count), order = [0];
parent[0] = 0;
for (let q = 0; q < order.length; q++) {
  const n = order[q] ?? 0;
  for (let e = first[n] ?? 0; e < (first[n + 1] ?? 0); e++) {
    const kind = EDGES[edges[e * E + of("type")]];
    if (kind === "weak") continue;
    const to = edges[e * E + of("to_node")] / N;
    if (parent[to] !== -1) continue;
    parent[to] = n;
    const name = edges[e * E + of("name_or_index")];
    by[to] = kind === "element" || kind === "hidden" ? `[${name}]` : `.${String(strings[name]).slice(0, 40)}`;
    order.push(to);
  }
}
const held = new Float64Array(count), most = new Float64Array(count);
for (let q = order.length - 1; q > 0; q--) { const n = order[q] ?? 0, p = parent[n] ?? 0; held[n] = (held[n] ?? 0) + size(n); held[p] = (held[p] ?? 0) + (held[n] ?? 0); most[p] = Math.max(most[p] ?? 0, held[n] ?? 0); }
const way = (/** @type {number} */ n) => { const w = []; for (let x = n; x && w.length < 9; x = parent[x] ?? 0) w.unshift(`${by[x]} <${label(x)}>`); return w.join(" "); };
// Where it branches: the holder, not everyone on the way to it.
const big = order.filter((n) => (held[n] ?? 0) > 0.5 * 1048576 && (most[n] ?? 0) < 0.6 * (held[n] ?? 0)).sort((x, y) => (held[y] ?? 0) - (held[x] ?? 0)).slice(0, 45);
for (const n of big) console.log(`## held | ${MB(held[n] ?? 0)} MB | ${way(n)}`);
spawnSync("taskkill", ["/F", "/T", "/PID", String(child.pid)]);
process.exit(0);
