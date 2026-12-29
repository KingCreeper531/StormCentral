import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ownForecast } from "./__fixtures__/own-forecast";

vi.mock("server-only", () => ({}));

/** Through the app's own routes, against a real server that does what a second one can do when it or the line to it is in trouble. */
const HOUR = 3_600_000;
let server: Server | null = null;
let asked = 0;
let clock = 0;

async function second(does: RequestListener) {
  server = createServer((req, res) => (asked++, does(req, res)));
  await new Promise<void>((ok) => server!.listen(0, "127.0.0.1", ok));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
const ours = (run: unknown = Date.now()) => ownForecast(run);
const stop = async () => {
  server?.closeAllConnections();
  await new Promise<void>((ok) => (server ? server.close(() => ok()) : ok()));
  server = null;
};
const says = (body: unknown, status = 200): RequestListener => (_, res) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));

async function app(address: string) {
  vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST_FOR", "stand-in");
  vi.stubEnv("OWN_FORECAST_BUILT_FOR", "stand-in");
  vi.stubEnv("OWN_FORECAST_SERVER", address);
  vi.resetModules();
  const { GET } = await import("@/app/api/own-forecast/route");
  const workers = await import("./workers");
  return {
    workers,
    ask: async () => {
      const began = performance.now();
      const res = await GET(new Request("https://app.example/api/own-forecast?lat=40&lon=-90"));
      return { status: res.status, ms: performance.now() - began, body: (await res.json()) as { error?: string; run?: number }, cache: res.headers.get("cache-control") };
    },
  };
}
/** Everything that ends without an answer: the same for the page as a server that isn't there today, and never kept by a cache. */
const NOTHING = { status: 503, cache: "no-store" };

describe("a worker in trouble", () => {
  beforeEach(() => {
    asked = 0;
    clock = 0;
    delete (globalThis as { __stormcentralWorkers?: unknown }).__stormcentralWorkers;
    const real = performance.now.bind(performance);
    vi.spyOn(performance, "now").mockImplementation(() => real() + clock);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(async () => {
    await stop();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("hands on what a well one says", async () => {
    const { ask } = await app(await second(says(ours(Date.now() - HOUR))));
    expect(await ask()).toMatchObject({ status: 200, body: { source: "own" } });
  });

  it("dead: says so at once", async () => {
    const at = await second(says({}));
    await stop();
    const { ask } = await app(at);
    const got = await ask();
    expect(got).toMatchObject(NOTHING);
    expect(got.ms).toBeLessThan(500);
  });

  it("dripping: a body that never ends is given up on, also after the memory was tidied", async () => {
    // (Node 22 forgets a fetch's time limit then, with redirect: "error".)
    setFlagsFromString("--expose-gc");
    const tidy = setInterval(runInNewContext("gc") as () => void, 50);
    try {
      const { ask } = await app(await second((_, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        const drip = setInterval(() => res.write(" "), 50);
        res.on("close", () => clearInterval(drip));
      }));
      const got = await ask();
      expect(got).toMatchObject(NOTHING);
      expect(got.ms).toBeLessThan(4_000);
    } finally {
      clearInterval(tidy);
    }
  });

  it("silent (the line is open and nothing comes): two seconds, three times, then nobody waits or is asked for a minute", async () => {
    const { ask } = await app(await second(() => {}));
    for (let i = 0; i < 3; i++) {
      const got = await ask();
      expect(got).toMatchObject(NOTHING);
      expect(got.ms).toBeLessThan(2_600);
    }
    const crowd = await Promise.all(Array.from({ length: 50 }, ask));
    expect(crowd.every((c) => c.status === 503 && c.ms < 200)).toBe(true);
    expect(asked).toBe(3);
    // After the minute one goes to look, and the others still don't wait.
    clock = 61_000;
    const [first, ...rest] = await Promise.all(Array.from({ length: 5 }, ask));
    expect(first!.ms).toBeGreaterThan(1_500);
    expect(rest.every((c) => c.ms < 200)).toBe(true);
    expect(asked).toBe(4);
  }, 20_000);

  it("a crowd that asks as the line goes waits once, two seconds", async () => {
    const { ask } = await app(await second(() => {}));
    const crowd = await Promise.all(Array.from({ length: 100 }, ask));
    expect(Math.max(...crowd.map((c) => c.ms))).toBeLessThan(3_000);
    expect((await ask()).ms).toBeLessThan(200);
  }, 20_000);

  it("cut in the middle of an answer: half of one is none", async () => {
    const { ask } = await app(
      await second((_, res) => {
        res.writeHead(200, { "Content-Type": "application/json", "Content-Length": "9000" });
        res.write(JSON.stringify(ours()).slice(0, 20));
        setTimeout(() => res.destroy(), 50);
      }),
    );
    const got = await ask();
    expect(got).toMatchObject(NOTHING);
    expect(got.ms).toBeLessThan(1_000);
  });

  it("silent in the middle of an answer, or slower than anybody waits: none either, within the same limit", async () => {
    const { ask } = await app(
      await second((_, res) => {
        res.writeHead(200, { "Content-Type": "application/json", "Content-Length": "9000" });
        res.write('{"source":"own"');
      }),
    );
    const got = await ask();
    expect(got).toMatchObject(NOTHING);
    expect(got.ms).toBeLessThan(2_600);
    await stop();
    const slow = await app(await second((req, res) => void setTimeout(() => says(ours())(req, res), 3_500)));
    expect(await slow.ask()).toMatchObject(NOTHING);
  }, 20_000);

  it("slow, but in time: used, and never counted as away", async () => {
    const { ask } = await app(await second((req, res) => void setTimeout(() => says(ours())(req, res), 700)));
    for (let i = 0; i < 4; i++) expect((await ask()).status).toBe(200);
  }, 20_000);

  it("stale: an old run is never handed on, whatever the worker's own clock says of it", async () => {
    for (const run of [Date.now() - 15 * HOUR, Date.now() + HOUR, undefined, "today"]) {
      const { ask } = await app(await second(says({ ...ours(), run })));
      expect(await ask(), String(run)).toMatchObject(NOTHING);
      await stop();
    }
    // What it says of itself isn't an answer that never came: it goes on being asked.
    const { ask } = await app(await second(says({ error: "No recent run" }, 503)));
    asked = 0;
    for (let i = 0; i < 6; i++) expect(await ask()).toMatchObject(NOTHING);
    expect(asked).toBe(6);
  });

  it("wrong: numbers that can't be weather aren't handed on, and it goes on being asked", async () => {
    let temp = 900;
    const { ask } = await app(await second((req, res) => says({ ...ours(), current: { ...ours().current, temp } })(req, res)));
    for (let i = 0; i < 4; i++) expect(await ask()).toMatchObject(NOTHING);
    temp = 9;
    expect((await ask()).status).toBe(200);
  });

  it.each([301, 302, 307, 308])("sending the question on to an address of this server (%i): nobody follows", async (status) => {
    let inside = 0;
    const inner = createServer((_, res) => (inside++, void res.end(JSON.stringify({ hours: [["2027-01-01T00:00:00Z", null, 1]] }))));
    await new Promise<void>((ok) => inner.listen(0, "127.0.0.1", ok));
    const { ask, workers } = await app(await second((_, res) => res.writeHead(status, { Location: `http://127.0.0.1:${(inner.address() as AddressInfo).port}/hours` }).end()));
    expect(await ask()).toMatchObject(NOTHING);
    const { GET } = await import("@/app/api/own-forecast/hours/route");
    expect((await GET(new Request("https://app.example/api/own-forecast/hours"))).status).toBe(503);
    await expect(workers.askWorker("forecast", "/x", { ms: 500, most: 100, init: { method: "POST", body: "{}" } })).rejects.toThrow();
    const work: (() => Promise<void>)[] = [];
    workers.workersHealth((w) => void work.push(w));
    await Promise.all(work.map((w) => w()));
    expect(inside).toBe(0);
    await new Promise((ok) => inner.close(ok));
  });

  it("packed: isn't asked for, and isn't unpacked", async () => {
    const asks: unknown[] = [];
    const { ask } = await app(
      await second((req, res) => {
        asks.push(req.headers["accept-encoding"]);
        res.writeHead(200, { "Content-Type": "application/json", "Content-Encoding": "gzip" }).end(gzipSync(JSON.stringify({ ...ours(), more: " ".repeat(5_000) })));
      }),
    );
    expect(await ask()).toMatchObject(NOTHING);
    expect(asks).toEqual(["identity"]);
  });

  it("a rush: some wait too long while others are answered, and it doesn't count as away", async () => {
    let n = 0;
    const { ask } = await app(await second((req, res) => (n++ % 2 ? undefined : void setTimeout(() => says(ours())(req, res), 300))));
    const rush = await Promise.all(Array.from({ length: 30 }, ask));
    expect(rush.filter((r) => r.status === 503)).toHaveLength(15);
    n = 0;
    expect((await ask()).status).toBe(200);
  }, 20_000);

  it("without an end, or far too long: given up long before it fills the memory", async () => {
    let sent = 0;
    const { ask } = await app(
      await second((_, res) => {
        res.writeHead(200, { "Content-Type": "application/json" });
        const more = () => { while (!res.destroyed && res.write(" ".repeat(65_536))) sent += 65_536; };
        res.on("drain", more);
        more();
      }),
    );
    const got = await ask();
    expect(got).toMatchObject(NOTHING);
    expect(sent).toBeLessThan(30_000_000);
  }, 20_000);

  it("hands on the log of hours, and only where there's a forecast of ours", async () => {
    await app(await second((req, res) => says(req.url === "/hours" ? { hours: [["2027-01-01T00:00:00Z", null, 3.5]], more: 1 } : {})(req, res)));
    const { GET } = await import("@/app/api/own-forecast/hours/route");
    const res = await GET(new Request("https://app.example/api/own-forecast/hours"));
    expect([res.status, await res.json()]).toEqual([200, { hours: [["2027-01-01T00:00:00Z", null, 3.5]] }]);
    // One question for everybody.
    await Promise.all(Array.from({ length: 40 }, () => GET(new Request("https://app.example/api/own-forecast/hours"))));
    expect(asked).toBe(1);
    vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST_FOR", "");
    expect((await GET(new Request("https://app.example/api/own-forecast/hours"))).status).toBe(404);
  });

  it("back again: used from the first question after the pause on", async () => {
    let well = false;
    const { ask } = await app(await second((req, res) => (well ? says(ours())(req, res) : void res.destroy())));
    for (let i = 0; i < 4; i++) expect((await ask()).status).toBe(503);
    well = true;
    expect((await ask()).status).toBe(503);
    clock = 61_000;
    expect((await ask()).status).toBe(200);
    expect((await ask()).status).toBe(200);
  });

  it("the health page says where each one runs, whether it answers and how old its newest result is", async () => {
    vi.stubEnv("NEXT_HOUR_DIR", "/nowhere");
    let run: string | null = new Date(Date.now() - 2 * HOUR).toISOString();
    const at = await second((req, res) => says({ ok: true, run })(req, res));
    const { workers } = await app(at);
    const work: (() => Promise<void>)[] = [];
    const health = () => workers.workersHealth((w) => void work.push(w));
    const look = async () => Promise.all(work.splice(0).map((w) => w()));
    expect(health()).toEqual({ forecast: { on: "second", answers: null, newest: null, ageMinutes: null, use: "stand-in" } });
    await look();
    expect(health()).toEqual({ forecast: { on: "second", answers: true, newest: run, ageMinutes: 120, use: "stand-in" } });
    // Asked again a moment later, it isn't looked at anew.
    expect(work).toHaveLength(0);
    clock = 61_000;
    run = null;
    health();
    await look();
    expect(health()).toEqual({ forecast: { on: "second", answers: true, newest: null, ageMinutes: null, use: "stand-in" } });
    await stop();
    clock = 122_000;
    health();
    await look();
    expect(health()!.forecast).toMatchObject({ on: "second", answers: false });
    vi.stubEnv("OWN_FORECAST_SERVER", "");
    vi.resetModules();
    expect((await import("./workers")).workersHealth(() => {})!.forecast!.on).toBe("here");
    vi.stubEnv("NEXT_PUBLIC_OWN_FORECAST_FOR", "");
    expect((await import("./workers")).workersHealth(() => {})).toBeUndefined();
  });
});
