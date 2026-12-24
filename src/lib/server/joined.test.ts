import { mkdir, mkdtemp, rename, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gunzipIfNeeded } from "@/lib/pro/nexrad/gzip";
import type { JoinedList } from "@/lib/radar/joined";

const T = Date.UTC(2026, 11, 23, 20, 10, 11);
const NAME = `${T}-4000000001.bin`;
const content = new Uint8Array(5_000).fill(90);
const listOf = (ages: number[]): JoinedList => ({ time: T, radars: Object.fromEntries(ages.map((min, i) => [`JK${i}`, { scans: [[T - min * 60_000, 4_000_000_001]], state: "ok" as const, lat: 37.59, lon: -83.31 }])) });

describe("our own radar map, handed out", () => {
  let dir: string;
  let routes: { list: typeof import("@/app/api/radar/joined/route").GET; piece: typeof import("@/app/api/radar/joined/[site]/[file]/route").GET; health: typeof import("./joined").joinedHealth };
  const getList = (headers: Record<string, string> = {}) => routes.list(new Request("http://app.test/api/radar/joined", { headers }));
  const getPiece = (site: string, file: string) => routes.piece(new Request("http://app.test/"), { params: Promise.resolve({ site, file }) });
  /** As the process writes it. */
  const put = async (list: unknown) => {
    await writeFile(path.join(dir, "new"), typeof list === "string" ? list : JSON.stringify(list));
    await rename(path.join(dir, "new"), path.join(dir, "latest.json"));
  };

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "joined-"));
    await mkdir(path.join(dir, "JKL"));
    await writeFile(path.join(dir, "JKL", NAME), gzipSync(content));
    await writeFile(path.join(dir, "secret.txt"), "no");
    vi.stubEnv("JOINED_RADAR_DIR", dir);
    vi.useFakeTimers({ now: T + 60_000, toFake: ["Date"] });
    vi.resetModules();
    routes = {
      list: (await import("@/app/api/radar/joined/route")).GET,
      piece: (await import("@/app/api/radar/joined/[site]/[file]/route")).GET,
      health: (await import("./joined")).joinedHealth,
    };
  });
  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  it("isn't there where it isn't installed, and nobody keeps that answer", async () => {
    const res = getList();
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(routes.health()).toBeUndefined();
  });

  it("gives the list, a short one when nothing changed, and the new one when it did", async () => {
    await put(listOf([0]));
    const res = getList();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(listOf([0]));
    expect(res.headers.get("cache-control")).toContain("s-maxage=15");
    const etag = res.headers.get("etag")!;
    expect(getList({ "if-none-match": etag }).status).toBe(304);
    await put(listOf([0, 1]));
    const next = getList({ "if-none-match": etag });
    expect(next.status).toBe(200);
    expect(await next.json()).toEqual(listOf([0, 1]));
  });

  it("knows a new list by more than its time: two can be written within the clock's one tick", async () => {
    for (const ages of [[0], [1], [0, 1]]) {
      await put(listOf(ages));
      await utimes(path.join(dir, "latest.json"), T / 1000, T / 1000);
      expect(await getList().json()).toEqual(listOf(ages));
    }
  });

  it("gives a piece as it is on the disk, zipped, to be kept", async () => {
    const res = await getPiece("JKL", NAME);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toMatch(/s-maxage=31536000.*immutable/);
    // Next doesn't pass this one on: browsers would get the zipped bytes and take them for the piece.
    expect(res.headers.get("content-encoding")).toBeNull();
    expect(await gunzipIfNeeded(new Uint8Array(await res.arrayBuffer()))).toEqual(content);
  });

  it.each([
    ["JKL", `${T + 1}-4000000001.bin`],
    ["LVX", NAME],
    ["..", "secret.txt"],
    ["JKL", "../secret.txt"],
    [".", `JKL/${NAME}`],
    ["jkl", NAME],
    ["JKL", `${NAME}.new`],
    ["JKL", "..%2Fsecret.txt"],
    ["JKL", ""],
  ])("has nothing under %s/%s, and nobody keeps that answer", async (site, file) => {
    const res = await getPiece(site, file);
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("");
  });

  it("tells the health page the newest scan and how many radars are new enough", async () => {
    const list = listOf([2, 5, 10, 13, 13, 60]);
    // One that scans slowly counts for longer.
    list.radars.JK4!.slow = 20 * 60_000;
    await put(list);
    expect(routes.health()).toEqual({ newest: new Date(T - 2 * 60_000).toISOString(), radars: 4 });
    // Stopped: the page still says since when.
    vi.setSystemTime(T + 3_600_000);
    expect(routes.health()).toEqual({ newest: new Date(T - 2 * 60_000).toISOString(), radars: 0 });
  });

  it.each(["", "{", "null", "[]", "{}", '{"radars":{}}', '{"radars":{"JKL":{}}}'])("never breaks the health page: %j", async (list) => {
    await put(list);
    expect(() => routes.health()).not.toThrow();
  });
});
