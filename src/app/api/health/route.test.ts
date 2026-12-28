import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN = "eyJh.eyJi.sig";
const HOST = "db.example.test";

/** What the page's request leaves for after its answer. */
const behind: (() => Promise<unknown>)[] = [];
vi.mock("next/server", () => ({ after: (work: () => Promise<unknown>) => void behind.push(work) }));

/** Stands in for the database: how each query ends. */
const query = vi.fn(async (): Promise<unknown> => undefined);
vi.mock("@/lib/db/client", async (original) => ({ ...(await original<object>()), getDb: async () => ({ run: query }) }));

const NOW = Date.parse("2026-12-22T12:00:00Z");
let GET: () => Response;
const ask = async () => {
  const res = GET();
  const text = await res.text();
  return { status: res.status, text, database: (JSON.parse(text) as { database: unknown }).database };
};
/** Runs what the answers left to do, for as long as it takes. */
const finish = async () => {
  const work = Promise.all(behind.splice(0).map((w) => w()));
  await vi.advanceTimersByTimeAsync(60_000);
  await work;
};

describe("GET /api/health", () => {
  beforeEach(async () => {
    vi.useFakeTimers({ now: NOW });
    vi.stubEnv("DATABASE_URL", `libsql://${HOST}`);
    vi.stubEnv("DATABASE_AUTH_TOKEN", TOKEN);
    vi.stubEnv("TURSO_DATABASE_URL", "");
    vi.spyOn(console, "error").mockImplementation(() => {});
    query.mockReset().mockResolvedValue(undefined);
    behind.length = 0;
    vi.resetModules();
    ({ GET } = await import("./route"));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("says the database works, once it has asked it", async () => {
    expect((await ask()).database).toBe("checking");
    await finish();
    expect((await ask()).database).toBe("up");
  });

  it("says how busy our own server is, and nothing of it on Vercel", async () => {
    vi.stubEnv("VERCEL", "");
    const load = (JSON.parse((await ask()).text) as { load?: number[] }).load;
    expect(load).toHaveLength(3);
    expect(load!.every((n) => n >= 0)).toBe(true);
    vi.stubEnv("VERCEL", "1");
    expect(JSON.parse((await ask()).text)).not.toHaveProperty("load");
  });

  it("tells a dead database apart, and still says the server is up", async () => {
    query.mockRejectedValue(new Error(`SERVER_ERROR: Server returned HTTP status 401 from ${HOST} for Bearer ${TOKEN}`));
    await ask();
    await finish();
    const { status, text, database } = await ask();
    expect(database).toBe("down");
    // What vps/app-deploy.sh, vps/failover.sh and the server test look for, and public/offline.html (the status).
    expect(status).toBe(200);
    expect(text).toContain('"ok":true');
    // Nothing about why, in the answer or in the log.
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).toContain("401");
    for (const said of [text, logged]) for (const secret of [TOKEN, HOST, "Bearer"]) expect(said).not.toContain(secret);
  });

  it("logs what kind of failure it was when the query's own error is wrapped around it", async () => {
    // What drizzle throws once the database was opened: the reason is only in its cause.
    query.mockRejectedValue(new Error("Failed query: select 1", { cause: new Error(`Server returned HTTP status 401 from ${HOST}`) }));
    await ask();
    await finish();
    query.mockResolvedValue(undefined);
    await ask();
    await finish();
    query.mockRejectedValue(new Error("Failed query: select 1", { cause: new TypeError("fetch failed", { cause: Object.assign(new Error(`getaddrinfo ENOTFOUND ${HOST}`), { code: "ENOTFOUND" }) }) }));
    await ask();
    await finish();
    expect(vi.mocked(console.error).mock.calls.map((c) => c.at(-1))).toEqual(["HTTP status 401", "ENOTFOUND"]);
  });

  it("never waits for a database that doesn't answer, and calls it down", async () => {
    query.mockReturnValue(new Promise(() => {}));
    // GET isn't async: there's nothing it could wait for.
    expect(GET()).toBeInstanceOf(Response);
    await finish();
    expect((await ask()).database).toBe("down");
    expect(vi.mocked(console.error).mock.calls.at(-1)?.at(-1)).toBe("no answer");
  });

  it("doesn't hold up an update of our own server for a database that doesn't answer", async () => {
    query.mockReturnValue(new Promise(() => {}));
    const held = async () => {
      let waits = true;
      void Promise.all(behind.splice(0).map((w) => w())).then(() => (waits = false));
      await vi.advanceTimersByTimeAsync(0);
      return waits;
    };
    // Next closes its port first and then waits for this work: visitors would be turned away until the look gives up.
    GET();
    expect(await held()).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    expect((await ask()).database).toBe("down");
    behind.length = 0;
    // Vercel stops a function once its answer is out, unless it's told there is more to do.
    vi.stubEnv("VERCEL", "1");
    vi.setSystemTime(Date.now() + 60_000);
    GET();
    expect(await held()).toBe(true);
  });

  it("may be read from any address: the page that says our server is gone asks the backup copy too (public/offline.html)", () => {
    expect(GET().headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("asks the database once a minute at most, however often it is asked itself", async () => {
    for (let i = 0; i < 500; i++) GET();
    expect(behind).toHaveLength(1);
    await finish();
    for (let i = 0; i < 500; i++) GET();
    await finish();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("doesn't pass off an old result as today's", async () => {
    await ask();
    await finish();
    vi.setSystemTime(NOW + 86_400_000);
    expect((await ask()).database).toBe("checking");
  });

  it("has nothing to say about a database that isn't configured, and doesn't make one", async () => {
    vi.stubEnv("DATABASE_URL", "");
    const { text, database } = await ask();
    expect(database).toBeNull();
    expect(text).toContain('"ok":true');
    expect(behind).toHaveLength(0);
  });

  it("says what the warnings for closed phones are doing, which doesn't make the server less up", async () => {
    const push = async () => (JSON.parse((await ask()).text) as { ok: boolean; push: unknown }).push;
    expect(await push()).toEqual({ state: "off" });
    const held = globalThis as { __stormcentralPush?: unknown };
    try {
      held.__stormcentralPush = { state: () => ({ state: "late", age: 90, missed: 0 }) };
      const { status, text } = await ask();
      expect(status).toBe(200);
      expect(text).toContain('"ok":true');
      expect(JSON.parse(text)).toMatchObject({ push: { state: "late", age: 90, missed: 0 } });
    } finally {
      delete held.__stormcentralPush;
    }
  });
});
