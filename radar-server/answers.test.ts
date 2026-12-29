import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetOwnRadar } from "../src/lib/server/own-radar/service";
import { radarServer } from "./answers";

vi.mock("node:os", async (real) => ({ ...(await real<typeof import("node:os")>()), loadavg: () => [0, 0, 0] }));

/** The app's own routes, with the real program at the other end of the line, or one that does what it does when it's in trouble. */
const NOW = Date.UTC(2026, 11, 28, 0, 32);
const file = readFileSync(path.join(import.meta.dirname, "../src/lib/server/__fixtures__/europe-made-up.h5"));
const name = (stamp: string) => `<Key>2026/12/2${stamp[7]}/OPERA/COMP/OPERA@${stamp}@0@DBZH.h5</Key>`;
const xml = (keys: string) => `<?xml version="1.0"?><ListBucketResult>${keys}</ListBucketResult>`;
const net = globalThis.fetch;
let server: Server | null = null;
/** Who in the world was asked for data. */
const outside: string[] = [];
const asked: string[] = [];

async function open(it: Server) {
  server = it.on("request", (req) => asked.push(req.url!));
  await new Promise<void>((ok) => server!.listen(0, "127.0.0.1", ok));
  vi.stubEnv("ABROAD_RADAR_SERVER", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  // (The address is read once.)
  vi.resetModules();
}
const broken = (does: RequestListener) => open(createServer(does));
async function close() {
  server?.closeAllConnections();
  await new Promise<void>((ok) => (server?.listening ? server.close(() => ok()) : ok()));
}

const on = async () => (await import("@/app/api/radar/intl/route")).GET(new Request("http://app.test/api/radar/intl?src=on"));
const times = async (src = "opera") => (await import("@/app/api/radar/intl/route")).GET(new Request(`http://app.test/api/radar/intl?src=${src}&minutes=60`));
const tile = async (time = "20261228T0020", src = "opera", y = "44.png") =>
  (await import("@/app/api/radar/own/[src]/[time]/[z]/[x]/[y]/route")).GET(new Request("http://app.test/"), { params: Promise.resolve({ src, time, z: "7", x: "64", y }) });

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  for (const name of ["__stormcentralWorkers", "__stormcentralRadarThere"]) delete (globalThis as Record<string, unknown>)[name];
  forgetOwnRadar();
  outside.length = asked.length = 0;
  vi.stubEnv("ABROAD_RADAR", "opera,brazil");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    if (url.startsWith("http://127.0.0.1:")) return net(url, init);
    outside.push(url);
    if (url.includes(".h5")) return Promise.resolve(new Response(new Uint8Array(file)));
    const today = url.includes(encodeURIComponent("2026/12/28")) || url.includes("2026/12/28");
    return Promise.resolve(new Response(xml((today ? ["0010", "0015", "0020", "0025"] : []).map((t) => name(`20261228T${t}`)).join(""))));
  });
});
afterEach(async () => {
  await close();
  server = null;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the radar pictures of the second server", () => {
  it("come through the app as if it had made them itself", async () => {
    const here = Buffer.from(await (await tile()).arrayBuffer());
    const list = await (await times()).json();
    forgetOwnRadar();
    await open(radarServer());
    expect(await (await on()).json()).toEqual({ on: ["opera", "brazil"] });
    expect(await (await times()).json()).toEqual(list);
    const res = await tile();
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "public, max-age=18000, s-maxage=86400, immutable"]);
    expect(Buffer.from(await res.arrayBuffer()).equals(here)).toBe(true);
    // Where the picture has nothing, the see-through pixel; and what there can't be.
    expect((await tile("20261228T0020", "opera", "127.png")).headers.get("content-type")).toBe("image/png");
    expect([(await tile("20261227T0020")).status, (await tile("20261228T0020", "italy")).status, (await tile("20261228T0020", "../status")).status]).toEqual([404, 404, 404]);
    const { run, memoryMb } = (await (await net(`${process.env.ABROAD_RADAR_SERVER}/status`)).json()) as { run: string; memoryMb: number };
    expect([run, memoryMb > 0]).toEqual(["2026-12-28T00:25:00.000Z", true]);
  });

  it("has an answer for every question, and only for these", async () => {
    await open(radarServer());
    const status = async (at: string, init?: RequestInit) => (await net(process.env.ABROAD_RADAR_SERVER + at, init)).status;
    expect(await Promise.all(["/", "/times", "/times?src=italy&minutes=60", "/times?src=opera&minutes=1e9", "/tile/opera/20261228T0020/7/64", "/tile/opera/20261228T0020/7/64/44.png/x", "/%zz"].map((x) => status(x)))).toEqual(Array(7).fill(404));
    expect(await status("/status", { method: "POST" })).toBe(405);
  });
});

describe("on a server of its own", () => {
  it("counts the machine's memory and not its own small limit, by which it would never make a picture", async () => {
    vi.spyOn(process, "availableMemory").mockReturnValue(340 << 20);
    vi.stubEnv("RADAR_MEMORY_MB", "100000");
    await open(radarServer());
    expect(await (await net(`${process.env.ABROAD_RADAR_SERVER}/try`)).json()).toEqual({ made: true, real: true });
    expect((await tile()).status).toBe(200);
    // In the app its limit counts, and /try says so to whoever installs.
    vi.stubEnv("RADAR_MEMORY_MB", undefined);
    expect(await (await net(`${process.env.ABROAD_RADAR_SERVER}/try`)).json()).toMatchObject({ made: false });
    const status = async () => (await net(`${process.env.ABROAD_RADAR_SERVER}/status`)).json();
    expect(await status()).toMatchObject({ ok: false, cannot: "the server is short of memory" });
    // Nor with a limit of its own that is too small for the work.
    vi.stubEnv("RADAR_MEMORY_MB", "100");
    expect(await status()).toMatchObject({ ok: false, cannot: "the program has too little memory of its own" });
  });

  it("says so when picture after picture fails", async () => {
    await open(radarServer());
    const get = async (at: string) => (await net(process.env.ABROAD_RADAR_SERVER + at)).json() as Promise<{ ok: boolean; cannot?: string }>;
    await get("/times?src=opera&minutes=60");
    const was = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (url.includes(".h5") ? Promise.resolve(new Response("not a radar file")) : was(url, init)));
    for (const t of ["0025", "0020", "0010"]) await net(`${process.env.ABROAD_RADAR_SERVER}/tile/opera/20261228T${t}/7/64/44.png`);
    const { ok, cannot } = await get("/status");
    expect([ok, typeof cannot]).toEqual([false, "string"]);
  });

  it("doesn't let whoever installs it wait for sources that hang", async () => {
    await open(radarServer());
    const was = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (url.startsWith("http://127.0.0.1:") ? was(url, init) : new Promise(() => {})));
    vi.useRealTimers();
    const timer = globalThis.setTimeout;
    // Its thirty seconds are three tenths of one here.
    vi.stubGlobal("setTimeout", (f: () => void, ms?: number) => timer(f, ms === 30_000 ? 300 : ms));
    const began = performance.now();
    expect(await (await net(`${process.env.ABROAD_RADAR_SERVER}/try`)).json()).toEqual({ made: true, real: false });
    expect(performance.now() - began).toBeLessThan(5_000);
  });

  it("goes by the app's clock", async () => {
    await open(radarServer());
    const list = async (now: number) => (await net(`${process.env.ABROAD_RADAR_SERVER}/times?src=opera&minutes=60&now=${now}`)).json();
    // Its own is an hour slow: without the app's word the newest pictures would be from the future.
    vi.setSystemTime(NOW - 3_600_000);
    expect(((await list(NOW)) as { times: number[] }).times.at(-1)).toBe(Date.UTC(2026, 11, 28, 0, 25));
    vi.setSystemTime(NOW);
    await list(NOW);
  });
});

/** What the page takes for "can't be shown right now", never for a country without radar. And nothing is made or fetched here. */
async function nothing() {
  const got = [await on(), await times(), await tile()];
  expect(got.map((r) => r.status >= 500)).toEqual([true, true, true]);
  expect(got.map((r) => r.headers.get("cache-control"))).toEqual(["no-store", "no-store", "no-store"]);
  expect(outside).toEqual([]);
}
describe("the second server away", () => {
  it("not there at all", async () => {
    await open(radarServer());
    await close();
    await nothing();
  });

  it("silent: nobody waits longer than it has to say hello, and after three nobody waits", async () => {
    await broken(() => {});
    const began = performance.now();
    await Promise.all(Array.from({ length: 40 }, () => tile()));
    expect(performance.now() - began).toBeLessThan(4_000);
    expect(asked).toEqual(["/status"]);
    await nothing();
    const crowd = performance.now();
    expect((await Promise.all(Array.from({ length: 40 }, () => tile()))).every((r) => r.status === 503)).toBe(true);
    expect(performance.now() - crowd).toBeLessThan(500);
  });

  it("cut off in the middle of a picture, and back again", async () => {
    let cut = true;
    const real = radarServer().listeners("request")[0] as RequestListener;
    await broken((req, res) => {
      if (!cut || !req.url!.startsWith("/tile")) return real(req, res);
      res.writeHead(200, { "Content-Length": 5_000 });
      res.write("half", () => res.destroy());
    });
    expect((await tile()).status).toBe(503);
    cut = false;
    expect((await tile()).status).toBe(200);
  });

  it("hands on nothing but a tile: no other picture, page or packed answer, and nothing large", async () => {
    let send: RequestListener = () => {};
    await broken((req, res) => (req.url === "/status" ? res.end("{}") : send(req, res)));
    const head = Buffer.from("89504e470d0a1a0a0000000d494844520000020000000200080300000000000000", "hex");
    const wrong: [string, RequestListener][] = [
      ["a page", (_, res) => res.writeHead(200, { "Content-Type": "text/html" }).end(`<script>${"x".repeat(100)}</script>`)],
      ["another picture", (_, res) => res.end(Buffer.concat([head.subarray(0, 16), Buffer.from("00000400", "hex"), head.subarray(20), Buffer.alloc(100)]))],
      ["packed", (_, res) => res.writeHead(200, { "Content-Encoding": "gzip" }).end(Buffer.concat([head, Buffer.alloc(100)]))],
      ["too large", (_, res) => res.end(Buffer.concat([head, Buffer.alloc(300_000)]))],
      ["sent on", (_, res) => res.writeHead(302, { Location: "http://127.0.0.1:1/" }).end()],
    ];
    for (const [what, how] of wrong) {
      send = how;
      expect((await tile()).status, what).toBe(503);
      delete (globalThis as Record<string, unknown>).__stormcentralWorkers;
    }
    send = (_, res) => res.writeHead(200, { "Content-Type": "text/html" }).end(Buffer.concat([head, Buffer.alloc(100)]));
    expect([(await tile()).status, (await tile()).headers.get("content-type")]).toEqual([200, "image/png"]);
  });

  it("names times there can't be, or answers for a picture there can't be", async () => {
    const good = Date.UTC(2026, 11, 28, 0, 20);
    const times_ = [-1e15, NOW - 2 * 86_400_000, good - 1, good, good, good - 600_000, NOW + 5 * 3_600_000, "x", null, 1.5];
    await broken((req, res) => (req.url === "/status" ? res.end("{}") : req.url!.startsWith("/times") ? res.end(JSON.stringify({ times: times_ })) : res.writeHead(204).end()));
    expect(((await (await times()).json()) as { times: string[] }).times).toEqual(["2026-12-28T00:10:00Z", "2026-12-28T00:20:00Z"]);
    asked.length = 0;
    expect((await tile("19990101T0000")).status).toBe(404);
    expect(asked).toEqual([]);
  });

  it("answers with an error or with something else", async () => {
    await broken((_, res) => res.writeHead(500).end("{}"));
    await nothing();
    await close();
    await broken((_, res) => res.end("<html>"));
    await nothing();
  });

  it("at rest by its server's order: the page is told so, hardly anybody asks, and nothing is fetched", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "rests-"));
    vi.stubEnv("RADAR_REST_FILE", path.join(dir, "rests"));
    writeFileSync(path.join(dir, "rests"), "");
    try {
      await open(radarServer());
      expect(await (await on()).json()).toEqual({ resting: true });
      for (let i = 0; i < 20; i++) expect([(await times()).status, (await tile()).status]).toEqual([502, 503]);
      expect([asked, outside]).toEqual([["/status"], []]);
      const { workersHealth } = await import("@/lib/server/workers");
      let look: Promise<void> | undefined;
      workersHealth((work) => void (look = work()));
      await look;
      expect(workersHealth(() => {})!.radar).toMatchObject({ on: "second", answers: true, resting: true });
      // It's over, and a minute later the app knows.
      rmSync(path.join(dir, "rests"));
      vi.spyOn(performance, "now").mockReturnValue(performance.now() + 61_000);
      expect(await (await on()).json()).toEqual({ on: ["opera", "brazil"] });
    } finally {
      rmSync(dir, { recursive: true });
    }
  });

  it("isn't asked for what is switched off here", async () => {
    await open(radarServer());
    vi.stubEnv("ABROAD_RADAR", "off");
    expect(await (await on()).json()).toEqual({ on: [] });
    expect([(await times()).status, (await tile()).status]).toEqual([502, 404]);
    expect(asked).toEqual([]);
  });
});
