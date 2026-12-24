import { mkdtemp, mkdir, readdir, readFile, rm, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pieceName, writePiece, type JoinedList } from "@/lib/radar/joined";
import { Bucket, keyOf } from "./bucket";
import { KEEP_MS, NotWritten, Store } from "./store";

const T = Date.UTC(2026, 11, 23, 20, 0, 0);
const MIN = 60_000;
const sites = ["JKL", "LVX"].map((id) => ({ id, lat: 37, lon: -83, heightM: 400 }));

describe("the folder", () => {
  let dir: string;
  let ticks = 0;
  const open = async () => {
    const store = new Store(dir, sites, () => ticks);
    await store.start();
    return store;
  };
  const files = async (site: string) => (await readdir(path.join(dir, site)).catch(() => [] as string[])).sort();
  const list = async () => JSON.parse(await readFile(path.join(dir, "latest.json"), "utf8")) as JoinedList;
  const some = (n: number) => new Uint8Array(100).fill(n);
  beforeEach(async () => {
    ticks = 0;
    dir = await mkdtemp(path.join(tmpdir(), "mosaic-"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("lists what's in it, and has no half files", async () => {
    const store = await open();
    await store.put("JKL", T, 10, some(1));
    await store.put("JKL", T - 5 * MIN, 10, some(2));
    store.state("JKL", "ok");
    await store.save(T + 1);
    expect(await list()).toEqual({ time: T + 1, radars: { JKL: { scans: [[T - 5 * MIN, 10], [T, 10]], state: "ok", lat: 37, lon: -83 } } });
    expect(await files("JKL")).toEqual([pieceName(T - 5 * MIN, 10), pieceName(T, 10)].sort());
    expect((await readdir(dir)).sort()).toEqual(["JKL", "latest.json"]);
  });

  it("keeps the first of two scans with the same name, and the file of a replaced one for ten minutes", async () => {
    const store = await open();
    await store.put("JKL", T, 10, some(1));
    await store.put("JKL", T, 10, some(2));
    expect(await readFile(path.join(dir, "JKL", pieceName(T, 10)))).toEqual(Buffer.from(some(1)));
    // The same scan with its classes.
    await store.put("JKL", T, 11, some(3));
    expect(store.newest("JKL")).toMatchObject({ time: T, area: 11 });
    ticks = 9 * MIN;
    await store.tidy(T);
    expect(await files("JKL")).toHaveLength(2);
    ticks = 11 * MIN;
    await store.tidy(T);
    expect(await files("JKL")).toEqual([pieceName(T, 11)]);
  });

  it("lets go of scans after two hours, and of the oldest when there's too much", async () => {
    const store = await open();
    await store.put("JKL", T - KEEP_MS - 1, 10, some(1));
    await store.put("JKL", T, 10, some(1));
    await store.tidy(T);
    expect(store.at("JKL", T - KEEP_MS - 1)).toBeUndefined();
    // Someone may have just got the list with it.
    expect(await files("JKL")).toHaveLength(2);

    await mkdir(path.join(dir, "LVX"));
    for (const m of [30, 20, 10]) {
      const file = path.join(dir, "LVX", pieceName(T - m * MIN, 10));
      await writeFile(file, "");
      await truncate(file, 150_000_000);
    }
    const full = await open();
    await full.tidy(T);
    expect(full.at("LVX", T - 30 * MIN)).toBeUndefined();
    expect(full.at("LVX", T - 20 * MIN)).toBeDefined();
    expect(full.at("JKL", T)).toBeDefined();
  });

  it("leaves nothing half written, and says that it's the writing that failed", async () => {
    const store = await open();
    await store.put("JKL", T - 5 * MIN, 10, some(1));
    // Something's in the way of the file's name.
    await mkdir(path.join(dir, "JKL", pieceName(T, 10), "x"), { recursive: true });
    await expect(store.put("JKL", T, 10, some(1))).rejects.toThrow(NotWritten);
    expect(await files("JKL")).toEqual([pieceName(T - 5 * MIN, 10), pieceName(T, 10)].sort());
    expect(store.newest("JKL")).toMatchObject({ time: T - 5 * MIN });
    await mkdir(path.join(dir, "latest.json", "x"), { recursive: true });
    await store.save(T).then(() => expect.fail("saved"), () => {});
    expect(store.stale).toBe(true);
    await rm(path.join(dir, "latest.json"), { recursive: true });
    await store.save(T);
    expect((await list()).radars.JKL!.scans).toHaveLength(1);
  });

  it("makes room on a full disk at once, but the last half hour stays", async () => {
    const store = await open();
    for (let m = 0; m < 100; m += 10) await store.put("JKL", T - m * MIN, 10, some(1));
    await store.tidy(T, true);
    expect(await files("JKL")).toHaveLength(8);
    for (let k = 0; k < 9; k++) await store.tidy(T, true);
    expect(await files("JKL")).toEqual([20, 10, 0].map((m) => pieceName(T - m * MIN, 10)).sort());
  });

  it("the list says for how long a slow radar's scans count", async () => {
    const store = await open();
    await store.put("JKL", T, 10, some(1));
    await store.save(T);
    store.slow("JKL", undefined);
    expect(store.stale).toBe(false);
    store.slow("JKL", 20 * MIN);
    expect(store.stale).toBe(true);
    await store.save(T);
    expect((await list()).radars.JKL!.slow).toBe(20 * MIN);
  });

  it("goes on after it was killed at any moment", async () => {
    const store = await open();
    await store.put("JKL", T - 5 * MIN, 10, some(1));
    await store.put("JKL", T - 5 * MIN, 11, some(2));
    store.state("JKL", "no classes");
    await store.save(T);
    // Written after the list, half written, somebody else's, and a radar that's gone.
    await writeFile(path.join(dir, "JKL", pieceName(T, 10)), some(3));
    await writeFile(path.join(dir, "JKL", `${pieceName(T + MIN, 10)}.new`), "half");
    await writeFile(path.join(dir, "JKL", "notes.txt"), "mine");
    await writeFile(path.join(dir, "latest.json.new"), "{");
    await mkdir(path.join(dir, "OLD"));
    await writeFile(path.join(dir, "OLD", pieceName(T, 10)), some(1));

    const next = await open();
    expect(next.newest("JKL")).toMatchObject({ time: T, area: 10 });
    expect(next.at("JKL", T - 5 * MIN)).toMatchObject({ area: 11 });
    expect(await files("JKL")).toContain("notes.txt");
    expect((await files("JKL")).filter((f) => f.endsWith(".new"))).toEqual([]);
    expect(await files("OLD")).toEqual([]);
    await next.save(T);
    expect((await list()).radars.JKL!.state).toBe("no classes");
    expect((await readdir(dir)).sort()).toEqual(["JKL", "OLD", "latest.json"]);
  });

  it("starts anew with a list that can't be read, and doesn't trip over a broken piece", async () => {
    await writeFile(path.join(dir, "latest.json"), "{oops");
    const store = await open();
    const piece = { site: "JKL", time: T, area: 10, elevation: 0.5, firstGateKm: 0.125, gateKm: 0.25, motion: null, nRadials: 1, nGates: 2, azimuths: Uint16Array.of(0), ends: Uint16Array.of(2), data: Uint8Array.of(90, 0) };
    await store.put("JKL", T, 10, gzipSync(writePiece(piece)));
    await store.put("JKL", T + 5 * MIN, 10, some(1));
    expect(await store.between("JKL", T - MIN, T + MIN)).toMatchObject({ time: T });
    expect(await store.between("JKL", T - MIN, T + 5 * MIN)).toBeNull();
    expect(await store.between("LVX", 0, Infinity)).toBeNull();
  });
});

describe("the bucket", () => {
  const listed = (...files: [name: string, put: number][]) => `<ListBucketResult>${files.map(([k, p]) => `<Contents><Key>${k}</Key><LastModified>${new Date(p).toISOString()}</LastModified></Contents>`).join("")}</ListBucketResult>`;
  const answering = (body: BodyInit | null, init: ResponseInit = {}, ticks = () => 0) => {
    const asked: string[] = [];
    const bucket = new Bucket("https://bucket.test", ticks, (async (url: string) => {
      asked.push(url);
      return new Response(body, { ...init, headers: { date: new Date(T).toUTCString(), ...init.headers } });
    }) as typeof fetch);
    return { bucket, asked };
  };
  const at = (min: number) => T + min * MIN;

  it("tells the time by the bucket's clock, however wrong this computer's is", async () => {
    let ticks = 5_000;
    const { bucket } = answering(listed(), {}, () => ticks);
    await bucket.list("JKL", "N0B", at(-10));
    ticks += 60_000;
    expect(Math.abs(bucket.now() - at(1))).toBeLessThan(1_000);
  });

  it("lists a radar's files after a time, without those named after an impossible one", async () => {
    const name = (min: number) => keyOf("JKL", "N0B", at(min));
    const { bucket, asked } = answering(listed([name(-8), at(-7)], [name(-4), at(-3)], [name(30), at(-2)], [name(-200), at(-1)], [keyOf("LVX", "N0B", at(-1)), at(0)]));
    expect((await bucket.list("JKL", "N0B", at(-300))).map((f) => f.time)).toEqual([at(-8), at(-4)]);
    expect(asked[0]).toBe("https://bucket.test/?list-type=2&max-keys=100&prefix=JKL_N0B_&start-after=JKL_N0B_2026_12_23_15_00_00");
    expect(bucket.heard).toBeGreaterThan(0);
  });

  it("knows a file that isn't there from a bucket that's in trouble", async () => {
    expect(await answering(null, { status: 404 }).bucket.get("x")).toBeNull();
    await expect(answering("busy", { status: 503 }).bucket.get("x")).rejects.toThrow("503");
    await expect(answering("<html>", {}).bucket.list("JKL", "N0B", T)).rejects.toThrow();
    await expect(answering("x", { headers: { "content-length": "900000000" } }).bucket.get("x")).rejects.toThrow("900000000 bytes");
  });
});
