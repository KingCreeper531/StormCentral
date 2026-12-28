import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { OwnGround, quarter, readGround } from "../../src/lib/map/own-ground";
import { tileId, tileOf } from "../../src/lib/own-map/pmtiles";
import type { Cell } from "../../src/lib/own-map/cells";
import { buildGround, finishGround, groundShare, groundSteps, isFlat, rounded, type GroundTools } from "./ground";
import type { Store } from "./store";

const N = 256;
const units = (m: number) => Math.round((m + 32768) * 256);
const ground = (height: (x: number, y: number) => number) => {
  const px = new Uint8ClampedArray(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const v = units(height(i % N, Math.floor(i / N)));
    px.set([v >> 16, (v >> 8) & 255, v & 255, 255], i * 4);
  }
  return px;
};
const at = (px: Uint8ClampedArray, x: number, y: number) => ((px[(y * N + x) * 4]! << 16) | (px[(y * N + x) * 4 + 1]! << 8) | px[(y * N + x) * 4 + 2]!) / 256 - 32768;

/** Two squares side by side: the west one a plain at 400 m, the east one with ridges only zoom 13 shows. */
const CELLS: Cell[] = [[238, 401], [239, 401]];
function setup() {
  const files = new Map<string, Uint8Array>();
  const store: Store = {
    put: async ({ path, data }) => void files.set(path, data),
    get: async (p) => files.get(p) ?? null,
    list: async (prefix) => [...files].filter(([p]) => p.startsWith(prefix)).map(([path, d]) => ({ path, size: d.length })),
    remove: async (paths) => paths.forEach((p) => files.delete(p)),
  };
  // A "picture" here is its number: the pixels are made from it, and written with a letter in front.
  const pictures = {
    read: async (b: Uint8Array) => {
      const [z, x] = tileOf(Number(new TextDecoder().decode(b)));
      return z === 13 && x >> 3 === 239 ? ground((i) => 400 + (i % 4 < 2 ? 0 : 9)) : ground(() => 400);
    },
    write: async (px: Uint8ClampedArray) => new TextEncoder().encode(`h${at(px, 2, 0)}`),
  };
  const tools: GroundTools = { store, pictures, get: async (z, x, y) => new TextEncoder().encode(String(tileId(z, x, y))), log: () => {}, now: () => 0 };
  return { files, store, tools };
}
const reader = (files: Map<string, Uint8Array>) => {
  const asked: string[] = [];
  let clock = 0;
  const own = new OwnGround({
    base: "https://own.example",
    unzip: async (b) => new Uint8Array(gunzipSync(b)),
    wait: () => new Promise(() => {}),
    now: () => (clock += 3000),
    fetch: async (url, init) => {
      asked.push(url.replace("https://own.example/", ""));
      const f = files.get(url.replace("https://own.example/", ""));
      const r = /bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get("range") ?? "");
      return !f ? new Response(null, { status: 404 }) : r ? new Response(f.slice(Number(r[1]), Number(r[2]) + 1), { status: 206 }) : new Response(f as BodyInit);
    },
  });
  return { own, asked, get: async (z: number, x: number, y: number) => { const t = await own.tile(z, x, y, new AbortController().signal); return t instanceof Uint8Array ? new TextDecoder().decode(t) : t; } };
};

describe("the build of our own ground", () => {
  it("writes what the app can read, leaves flat ground out, and is only in use at the end", async () => {
    const { files, store, tools } = setup();
    for (const i of [0, 1]) expect(await buildGround("ground-1", CELLS, i, 2, 1, tools)).toBe(true);
    expect(files.has("ground.json")).toBe(false);
    expect(await finishGround("ground-1", CELLS, tools)).toBe(true);
    expect(readGround(JSON.parse(new TextDecoder().decode(files.get("ground.json"))))?.folder).toBe("ground-1");
    const { get } = reader(files);
    expect([await get(5, 7, 12), await get(8, 59, 100), await get(10, 238, 401), await get(11, 476, 802), await get(12, 952, 1604)]).toEqual(Array(5).fill("h400"));
    expect([await get(13, 238 * 8, 401 * 8), await get(13, 239 * 8, 401 * 8)]).toEqual(["flat", "h409"]);
    // Next door and abroad the free source goes on.
    expect([await get(12, 960, 1604), await get(8, 135, 90), await get(3, 1, 3)]).toEqual([null, null, null]);
    expect((await store.list("ground-1/c/")).length).toBe(2);
  });
  it("goes on where it stopped, and never puts half of it in use", async () => {
    const { files, tools } = setup();
    let down = true;
    const get: GroundTools["get"] = async (z, x, y) => (down && z === 12 && x >> 2 === 239 ? Promise.reject(new Error("503")) : tools.get(z, x, y));
    expect(await buildGround("ground-1", CELLS, 0, 1, 1, { ...tools, get })).toBe(false);
    expect(await finishGround("ground-1", CELLS, tools)).toBe(false);
    down = false;
    expect(await buildGround("ground-1", CELLS, 0, 1, 1, { ...tools, get })).toBe(true);
    files.delete("ground-1/c/238-401.bin");
    expect(await finishGround("ground-1", CELLS, tools)).toBe(false);
    expect(files.has("ground.json")).toBe(false);
  });
  it("ends at zoom 12 in Alaska, which the app draws larger", async () => {
    const { files, tools } = setup();
    const alaska: Cell[] = [[239, 300]];
    await buildGround("ground-1", alaska, 0, 1, 1, tools);
    expect(await finishGround("ground-1", alaska, tools)).toBe(true);
    const { get } = reader(files);
    expect([await get(12, 956, 1200), await get(13, 1912, 2400)]).toEqual(["h400", "flat"]);
  });
  it("stops at what was agreed to", async () => {
    const { files, tools } = setup();
    await buildGround("ground-1", CELLS, 0, 1, 1, tools);
    expect(await finishGround("ground-1", CELLS, tools, false, 100)).toBe(false);
    expect(files.has("ground.json")).toBe(false);
  });
  it("deals every square to one machine", () => {
    const steps = groundSteps(Array.from({ length: 700 }, (_, i): Cell => [i % 100, Math.floor(i / 100) * 9]));
    expect([0, 1, 2, 3, 4].flatMap((i) => groundShare(steps, i, 5)).map((s) => s.id).sort()).toEqual(steps.map((s) => s.id).sort());
  });
  it("rounds to steps nobody sees, also below the sea", () => {
    expect([12.3, -11.9, 0.24].map((h) => at(rounded(ground(() => h), 0.5), 5, 5))).toEqual([12.5, -12, 0]);
  });
  it("calls ground flat only when a quarter of the tile before says the same", () => {
    const slope = (k: number, ox = 0) => ground((x) => 100 + (ox * N + x) * k);
    // An even slope is the same at any zoom, right up to the edge between two quarters.
    const parent = ground((x) => 100 + (x * 2 + 0.5) * 0.5);
    expect([isFlat(slope(0.5), parent, 0, 0), isFlat(slope(0.5, 1), parent, 1, 1)]).toEqual([true, true]);
    expect(isFlat(ground((x) => 100 + x * 0.5 + (x % 8 < 4 ? 0 : 3)), parent, 0, 0)).toBe(false);
    expect(at(quarter(parent, N, 0, 0), 255, 9)).toBeCloseTo(at(quarter(parent, N, 1, 0), 0, 9) - 0.5, 1);
  });
});

describe("our own ground in the app", () => {
  it("leaves everything to the free source when it isn't there, and after three failures", async () => {
    const none = reader(new Map());
    expect([await none.get(12, 952, 1604), await none.get(12, 953, 1604)]).toEqual([null, null]);
    expect(none.asked).toEqual(["ground.json"]);
    const { files, tools } = setup();
    await buildGround("ground-1", CELLS, 0, 1, 1, tools);
    await finishGround("ground-1", CELLS, tools);
    files.delete("ground-1/c/238-401.bin");
    const broken = reader(files);
    for (let i = 0; i < 5; i++) expect(await broken.get(12, 952 + (i % 4), 1604)).toBeNull();
    expect(broken.asked.filter((u) => u.endsWith("238-401.bin"))).toHaveLength(3);
  });
  it("doesn't take a browser that was busy for a slow answer", async () => {
    // The answer is there once the browser has had two turns, however long the first of them took.
    let turns = 0;
    let answer = () => {};
    const wait = async () => {
      if (++turns === 2) answer();
      await new Promise((r) => setTimeout(r, 5));
    };
    const own = new OwnGround({ base: "", unzip: async (b) => b, wait, fetch: () => new Promise((r) => (answer = () => r(new Response(JSON.stringify({ version: 1, folder: "ground-1", cover: {} }))))) });
    await own.tile(12, 850, 1550, new AbortController().signal);
    expect((own as unknown as { failures: number }).failures).toBe(0);
  });
  it("counts a busy moment that holds up many tiles as one failure", async () => {
    let now = 0;
    let asked = 0;
    const own = new OwnGround({ base: "", unzip: async (b) => b, wait: async () => {}, now: () => now, fetch: () => (asked++, new Promise(() => {})) });
    const dozen = () => Promise.all(Array.from({ length: 12 }, (_, i) => own.tile(12, 850 + i, 1550, new AbortController().signal)));
    for (let burst = 0; burst < 3; burst++, now += 3000) expect(await dozen()).toEqual(Array(12).fill(null));
    expect(asked).toBe(1);
    expect((own as unknown as { failures: number }).failures).toBe(3);
  });
});
