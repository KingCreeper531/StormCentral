import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

/**
 * A server that begins its answer and then sends a byte now and then, or none, must be given up on in time, also when
 * memory is cleared meanwhile: Node 22 forgets the limit then (fetch-straight.ts).
 */
vi.mock("server-only", () => ({}));
setFlagsFromString("--expose-gc");
const clear = runInNewContext("gc") as () => void;

const LIMIT_MS = 1_000;
let server: Server;
let at = "";
let elsewhere = 0;
beforeAll(async () => {
  server = createServer((req, res) => {
    req.resume();
    if (req.url!.includes("elsewhere")) return void (elsewhere++, res.end("{}"));
    if (req.url!.includes("away")) return void res.writeHead(302, { Location: "/elsewhere" }).end("{}");
    if (req.url!.includes("same")) return void res.writeHead(304).end();
    res.writeHead(200);
    res.write(" ");
    if (req.url!.includes("stall")) return;
    const drip = setInterval(() => res.write(" "), 100);
    res.on("close", () => clearInterval(drip));
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  vi.stubEnv("OWN_FORECAST_SERVER", at);
  // Canada's and Google's have 10 seconds.
  const real = AbortSignal.timeout.bind(AbortSignal);
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => real(Math.min(ms, LIMIT_MS)));
});
beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterAll(() => {
  server.closeAllConnections();
  server.close();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** How long it takes to fail, ms; Infinity when it goes on. */
async function failsIn(ask: () => Promise<unknown>): Promise<number> {
  const began = performance.now();
  const clearing = setInterval(clear, 150);
  let giveUp: ReturnType<typeof setTimeout> | undefined;
  try {
    const got = await Promise.race([ask().then(() => "an answer", () => "failed"), new Promise<string>((r) => (giveUp = setTimeout(() => r("goes on"), 4 * LIMIT_MS)))]);
    expect(got).not.toBe("an answer");
    return got === "failed" ? performance.now() - began : Infinity;
  } finally {
    clearInterval(clearing);
    clearTimeout(giveUp);
  }
}
const google = async (where: string) => {
  vi.stubEnv("GOOGLE_STAND_IN", `${at}/${where}`);
  const { askGoogle } = await import("../auth/google");
  return askGoogle({ id: "us", secret: "x", site: "https://storm.test" }, "code", { state: "s", nonce: "n", verifier: "v" } as never);
};
const ASKS: [string, (where: string) => Promise<unknown>][] = [
  ["our own programs (workers.ts)", async (where) => (await import("./workers")).askWorker("forecast", `/${where}`, { ms: LIMIT_MS, most: 10_000 })],
  ["Canada's warning files (canada-feed.ts)", async (where) => (await import("./canada-feed")).load(`${at}/${where}`)],
  ["other countries' warnings (world/gather.ts)", async (where) => (await import("./world/gather")).load(`${at}/${where}`, 10_000, null, LIMIT_MS)],
  ["Google (auth/google.ts)", google],
];

it.each(ASKS)("%s: gives up in time on a server that drips or stalls, and is sent nowhere else", async (_, ask) => {
  await ask("away").catch(() => {});
  for (const where of ["drip", "stall"]) expect(await failsIn(() => ask(where)), where).toBeLessThan(2.5 * LIMIT_MS);
  expect(await failsIn(() => ask("away"))).toBeLessThan(LIMIT_MS / 2);
  expect(elsewhere).toBe(0);
});

it("takes \"the same as before\" for an answer", async () => {
  expect(await (await import("./world/gather")).load(`${at}/same`, 100, "Tue, 29 Dec 2026 10:00:00 GMT", LIMIT_MS)).toBe("same");
});

it("four of Canada's files that hang keep neither the next one nor the list waiting", async () => {
  vi.resetModules();
  const { load, reader } = await import("./canada-feed");
  const { canadaList } = await import("../feeds/canada-list");
  const real = globalThis.fetch;
  const read: string[] = [];
  const fifth = "T_5.cap";
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (String(url).startsWith("https://api.weather.gc.ca/") ? Promise.resolve(Response.json({ features: [{ id: "a", geometry: { type: "Polygon", coordinates: [[[-80, 45], [-79, 45], [-79, 46], [-80, 45]]] }, properties: { alert_name_en: "blizzard warning" } }] })) : real(url, init)));
  const clearing = setInterval(clear, 150);
  try {
    const tell = reader({ add: () => true, join: vi.fn() } as never, async (url) => (url.endsWith(fifth) ? (read.push(url), "<alert/>") : load(`${at}/drip`)), () => {}, 10);
    for (let i = 1; i <= 5; i++) tell(`20261229T100000.000 https://dd.weather.gc.ca/ /20261229/WXO-DD/alerts/cap/20261229/CWHX/14/T_${i}.cap`);
    expect((await canadaList()).features).toHaveLength(1);
    expect(read).toEqual([]);
    // Each is tried twice.
    await vi.waitFor(() => expect(read).toHaveLength(1), { timeout: 5 * LIMIT_MS, interval: 50 });
  } finally {
    clearInterval(clearing);
    vi.unstubAllGlobals();
  }
});

it("nobody brings back what loses the limit", () => {
  const root = path.resolve(import.meta.dirname, "../../..");
  // (public/ and android/ run in browsers and phones.)
  const files = execFileSync("git", ["ls-files", "--", "*.ts", "*.tsx", "*.mjs", "*.cjs", "*.js", "*.sh", "*.yml"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 }).split("\n").filter((f) => f && !/^(public|android)\/|\.test\.|fetch-straight\.ts$/.test(f));
  expect(files.length).toBeGreaterThan(500);
  const LOSES = /\bredirect["']?\s*:\s*["'`]error["'`]|\bfetch\(\s*new Request\(/;
  expect([`fetch(x, { redirect: "error" })`, `fetch(new Request(x, { signal }))`, `fetch(x, { redirect: "manual" })`].map((x) => LOSES.test(x))).toEqual([true, true, false]);
  expect(files.filter((f) => LOSES.test(readFileSync(path.join(root, f), "utf8"))), "use fetchStraight (src/lib/server/fetch-straight.ts), and give fetch its signal itself").toEqual([]);
});
