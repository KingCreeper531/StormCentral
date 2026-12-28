import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cellPath, coverOf, covers, coversTile, packPath, readCurrent, tilePath, type Current, type WorldNote } from "./cells";
import { tileId, writeFile } from "./pmtiles";
import { ownMapWanted } from "./switch";
import { GIVE_UP_MS, HEDGE_MS, LONGEST_MS, OwnTiles, type Setup } from "./tiles";

const BASE = "https://map.example";
const CELL = [233, 403] as const;
const CURRENT: Current = { version: 1, month: "2026-12", cover: coverOf([CELL, [234, 403]]), houses: coverOf([CELL]) };
const words = (s: string) => new TextEncoder().encode(s.startsWith("{") ? s : `\x1a${s}`);
const read = (b: ArrayBuffer) => new TextDecoder().decode(b).replace(/^\x1a/, "");
/** Noise doesn't pack, so this square is longer than its first 16 KB. */
const noise = Uint8Array.from({ length: 30_000 }, (_, i) => i === 0 ? 0x1a : (i * 7919 + ((i * i) % 251)) % 256);
const INFO = { minZoom: 11, maxZoom: 15, bounds: [-98, 35, -97, 36] as const, metadata: {} };
let made = 0;
const file = (tiles: [number, number, number, Uint8Array][]) => writeFile(tiles.map(([z, x, y, d]) => ({ id: tileId(z, x, y), data: gzipSync(d) })).sort((a, b) => a.id - b.id), INFO, gzipSync, () => `${made++}`);

const FILES: Record<string, Uint8Array> = {
  "current.json": words(JSON.stringify(CURRENT)),
  [tilePath("2026-12", 5, 7, 12)]: words("zoomed out"),
  [cellPath("2026-12", "m", CELL)]: file([[11, 466, 806, noise], [15, 233 * 32, 403 * 32, words("a street")], [15, 233 * 32 + 31, 403 * 32 + 31, words("far down the file")]]),
  [cellPath("2026-12", "h", CELL)]: file([[14, 233 * 16, 403 * 16, words("a house")]]),
};

/** A storage and CARTO in one, that notes what it's asked. */
function world(how: { own?: (url: string) => Promise<Response> | undefined; carto?: () => Promise<Response> } = {}) {
  const asked: string[] = [];
  const fetch: Setup["fetch"] = async (url, init) => {
    const range = /bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get("range") ?? "");
    asked.push(url.replace(BASE, "") + (range ? ` ${range[1]}` : ""));
    if (init?.signal?.aborted) throw new DOMException("stopped", "AbortError");
    if (url.startsWith("https://carto.example")) return (await how.carto?.()) ?? new Response(words("carto's"));
    const special = how.own?.(url);
    if (special) return special;
    const f = FILES[url.slice(BASE.length + 1)];
    if (!f) return new Response(null, { status: 404 });
    return range ? new Response(f.slice(Number(range[1]), Number(range[2]) + 1), { status: 206 }) : new Response(f as BodyInit);
  };
  return { asked, setup: { base: BASE, carto: async () => "https://carto.example/{z}/{x}/{y}", fetch } satisfies Setup };
}
const street = [15, 233 * 32, 403 * 32] as const;

describe("tiles of our own map", () => {
  it("takes a file that came before it was asked for, once, and asks for one that didn't", async () => {
    const { asked, setup } = world();
    const early = new Map<string, Promise<ArrayBuffer | null>>([[tilePath("2026-12", 5, 7, 12), Promise.resolve(Uint8Array.from(gzipSync(words("zoomed out"))).buffer)]]);
    const own = new OwnTiles({ ...setup, early: (path) => (early.has(path) ? [early.get(path)!, early.delete(path)][0] as Promise<ArrayBuffer> : undefined) });
    const get = async () => new TextDecoder().decode((await own.get("map", 5, 7, 12)).data);
    expect(await get()).toBe(new TextDecoder().decode(words("zoomed out")));
    expect(asked).toEqual(["/current.json"]);
    await get();
    expect(asked).toEqual(["/current.json", "/2026-12/t/5/7/12.bin"]);
    const failed = world();
    await new OwnTiles({ ...failed.setup, early: async () => null }).get("map", 5, 7, 12);
    expect(failed.asked).toEqual(["/current.json", "/2026-12/t/5/7/12.bin"]);
  });

  it("takes CARTO's for a web page in a tile's place, and doesn't keep it", async () => {
    let page = true;
    const { setup } = world({ own: (u) => (page && !u.endsWith("current.json") ? Promise.resolve(new Response("<!DOCTYPE html>".repeat(2000))) : undefined) });
    const kept = new Map<string, ArrayBuffer>();
    const shelf = { get: async (k: string) => kept.get(k) ?? null, put: (k: string, d: ArrayBuffer) => void kept.set(k, d) };
    const tiles = new OwnTiles({ ...setup, shelf });
    expect((await tiles.get("map", 5, 7, 12)).from).toBe("carto");
    expect((await tiles.get("map", ...street)).from).toBe("carto");
    expect(kept.size).toBe(0);
    page = false;
    expect((await new OwnTiles({ ...setup, shelf }).get("map", ...street)).from).toBe("own");
  });

  it("doesn't take another piece of the file than it asked for, though it begins like a tile", async () => {
    const answer = (range: string) => world({ own: (url) => (url.endsWith("/m/233-403.bin") ? Promise.resolve(new Response(new Uint8Array(30_000).fill(0x1a), { status: 206, headers: { "content-range": range } })) : undefined) });
    // The list is good; only the piece after it isn't.
    const far = [15, 233 * 32 + 31, 403 * 32 + 31] as const;
    for (const shift of [0, 1, -1]) {
      const kept: string[] = [];
      const good = world();
      const fetch: Setup["fetch"] = async (url, init) => {
        const res = await good.setup.fetch(url, init);
        const range = /bytes=(\d+)-(\d+)/.exec(new Headers(init?.headers).get("range") ?? "");
        if (!range || range[1] === "0") return res;
        return new Response(await res.arrayBuffer(), { status: 206, headers: { "content-range": `bytes ${Number(range[1]) + shift}-${Number(range[2]) + shift}/99999` } });
      };
      const tiles = new OwnTiles({ ...good.setup, fetch, shelf: { get: async () => null, put: (k) => void kept.push(k) } });
      expect((await tiles.get("map", ...far)).from).toBe(shift ? "carto" : "own");
      expect(kept).toHaveLength(shift ? 1 : 2);
    }
    expect((await new OwnTiles(answer("bytes 16384-46383/99999").setup).get("map", ...far)).from).toBe("carto");
  });

  it("asks past the browser's own copy when that isn't a tile", async () => {
    const { setup } = world();
    const how: (string | undefined)[] = [];
    const fetch: Setup["fetch"] = async (url, init) => {
      if (!url.includes("/t/")) return setup.fetch(url, init);
      how.push(init?.cache);
      return init?.cache === "reload" ? setup.fetch(url, init) : new Response("<html>");
    };
    expect((await new OwnTiles({ ...setup, fetch }).get("map", 5, 7, 12)).from).toBe("own");
    expect(how).toEqual([undefined, "reload"]);
  });

  it("doesn't take a web page for one of CARTO's tiles either", async () => {
    const { setup } = world({ carto: () => Promise.resolve(new Response("<html>")) });
    await expect(new OwnTiles(setup).get("map", 12, 2200, 1400)).rejects.toThrow("isn't a tile");
  });

  it("asks for the month again after a minute when that didn't work the first time", async () => {
    vi.useFakeTimers();
    let down = true;
    const { asked, setup } = world({ own: () => (down ? Promise.resolve(new Response("<html>")) : undefined) });
    const tiles = new OwnTiles(setup);
    expect((await tiles.get("map", 5, 7, 12)).from).toBe("carto");
    down = false;
    vi.advanceTimersByTime(59_000);
    expect((await tiles.get("map", 5, 7, 12)).from).toBe("carto");
    vi.advanceTimersByTime(2_000);
    expect((await tiles.get("map", 5, 7, 12)).from).toBe("own");
    expect(asked.filter((u) => u === "/current.json")).toHaveLength(2);
    vi.useRealTimers();
  });

  it("takes one request far out, and one for a square's list and tile where both fit in its start", async () => {
    const { asked, setup } = world();
    const tiles = new OwnTiles(setup);
    expect(read((await tiles.get("map", 5, 7, 12)).data)).toBe("zoomed out");
    expect(asked).toEqual(["/current.json", "/2026-12/t/5/7/12.bin"]);
    const house = await tiles.get("houses", 14, 233 * 16, 403 * 16);
    expect([read(house.data), house.from]).toEqual(["a house", "own"]);
    expect(asked.slice(2)).toEqual(["/2026-12/h/233-403.bin 0"]);
  });

  it("asks for a square's list once for all its tiles", async () => {
    const { asked, setup } = world();
    const tiles = new OwnTiles(setup);
    const [a, b, big] = await Promise.all([tiles.get("map", ...street), tiles.get("map", 15, 233 * 32 + 31, 403 * 32 + 31), tiles.get("map", 11, 466, 806)]);
    expect([read(a.data), read(b.data)]).toEqual(["a street", "far down the file"]);
    expect(new Uint8Array(big.data)).toEqual(noise);
    expect(asked.filter((u) => u.endsWith(".bin 0"))).toHaveLength(1);
  });

  it("says there's nothing where a square has no tile or no houses, without asking anybody else", async () => {
    const { asked, setup } = world();
    const tiles = new OwnTiles(setup);
    expect((await tiles.get("map", 15, 233 * 32 + 5, 403 * 32)).from).toBe("none");
    expect((await tiles.get("houses", 14, 234 * 16, 403 * 16)).from).toBe("none");
    expect(asked.some((u) => u.includes("carto"))).toBe(false);
  });

  it("finds house numbers in a tile of their own, and before 2027-02 in the houses' one", async () => {
    const at = [14, 233 * 16, 403 * 16] as const;
    const old = world();
    expect(read((await new OwnTiles(old.setup).get("numbers", ...at)).data)).toBe("a house");
    const path = cellPath("2026-12", "h", CELL);
    const apart = file([[14, at[1], at[2], words("a house")], [15, at[1] * 2, at[2] * 2, words("its number")]]);
    const { setup } = world({ own: (url) => (url.endsWith(path) ? Promise.resolve(new Response(apart as BodyInit)) : undefined) });
    const tiles = new OwnTiles(setup);
    expect([read((await tiles.get("houses", ...at)).data), read((await tiles.get("numbers", ...at)).data)]).toEqual(["a house", "its number"]);
  });
  it("shows no house numbers where there are none or they don't come, and asks CARTO for none", async () => {
    const abroad = world();
    expect((await new OwnTiles(abroad.setup).get("numbers", 14, 8800, 5600)).from).toBe("none");
    const down = world({ own: (url) => (url.includes("/h/") ? Promise.resolve(new Response(null, { status: 500 })) : undefined) });
    expect((await new OwnTiles(down.setup).get("numbers", 14, 233 * 16, 403 * 16)).from).toBe("none");
    expect([...abroad.asked, ...down.asked].filter((u) => u.includes("carto"))).toEqual([]);
  });
  it("asks for the world's note again a minute after it didn't come, not with every tile and not hours later", async () => {
    let t = 1_000_000;
    const { asked, setup } = world();
    const tiles = new OwnTiles({ ...setup, now: () => t });
    const notes = () => asked.filter((u) => u.endsWith("world.json")).length;
    for (const x of [2200, 2201, 2202]) await tiles.get("map", 12, x, 1400);
    expect(notes()).toBe(1);
    t += 61_000;
    await tiles.get("map", 12, 2203, 1400);
    expect(notes()).toBe(2);
  });
  it("reads zoom 7 to 10 from packs in a month that has them, and the first zooms as before", async () => {
    const packs = JSON.stringify({ ...CURRENT, packs: true });
    const pack = file([[7, 29, 50, words("near")], [8, 58, 100, words("nearer")]]);
    const { asked, setup } = world({ own: (url) => (url.endsWith("current.json") ? Promise.resolve(new Response(packs)) : url.endsWith(packPath("2026-12", 7, 29, 50)) ? Promise.resolve(new Response(pack as BodyInit)) : undefined) });
    const own = new OwnTiles(setup);
    expect([read((await own.get("map", 7, 29, 50)).data), read((await own.get("map", 8, 58, 100)).data), read((await own.get("map", 5, 7, 12)).data)]).toEqual(["near", "nearer", "zoomed out"]);
    expect(asked).toEqual(["/current.json", "/2026-12/w/14-25.bin 0", "/2026-12/t/5/7/12.bin"]);
    // The pack of the US's zoom 9 and 10 isn't there: CARTO's, not a hole.
    expect((await own.get("map", 9, 116, 201)).from).toBe("carto");
  });
  it("starts abroad with the world's note of the last visit, and drops it when its folder is gone", async () => {
    const note = (folder: string): WorldNote => ({ version: 1, folder, far: coverOf([[137, 87]]), near: {} });
    const path = (folder: string) => cellPath(folder, "f", [137, 87]);
    const f = file([[9, 274, 174, words("abroad")]]);
    let there = "world-2026-12";
    let note_ = there;
    const kept = new Map<string, ArrayBuffer>();
    const shelf = { get: async (k: string) => kept.get(k) ?? null, put: (k: string, d: ArrayBuffer) => void (k === "world.json" && kept.set(k, d)) };
    const never = new Promise<Response>(() => {});
    let silent = false;
    const visit = () => {
      const w = world({ own: (url) => (url.endsWith("world.json") ? (silent ? never : Promise.resolve(new Response(JSON.stringify(note(note_))))) : url.endsWith(path(there)) ? Promise.resolve(new Response(f as BodyInit)) : undefined) });
      const own = new OwnTiles({ ...w.setup, shelf });
      return async () => (await own.get("map", 9, 274, 174)).from;
    };
    expect(await visit()()).toBe("own");
    expect(kept.has("world.json")).toBe(true);
    silent = true;
    expect(await visit()()).toBe("own");
    // A new world since: the first tile finds out, the next has it.
    silent = false;
    there = note_ = "world-2027-02";
    const get = visit();
    await get();
    expect(await get()).toBe("own");
  });
  it("leaves the world abroad to CARTO without asking for anything of ours, until ours is wanted there", async () => {
    let wanted = false;
    const { asked, setup } = world();
    const tiles = new OwnTiles({ ...setup, abroad: () => wanted });
    expect((await tiles.get("map", 12, 2200, 1400)).from).toBe("carto");
    expect(asked).toEqual(["/current.json", "https://carto.example/12/2200/1400"]);
    expect(tiles.leftToCarto).toBe(true);
    wanted = true;
    await tiles.get("map", 12, 2201, 1400);
    expect(asked).toContain("/world.json");
  });
  it("uses CARTO's outside the US while we have no world of our own", async () => {
    const { asked, setup } = world();
    expect((await new OwnTiles(setup).get("map", 12, 2200, 1400)).from).toBe("carto");
    expect(asked).toEqual(["/current.json", "/world.json", "https://carto.example/12/2200/1400"]);
  });

  it("keeps pieces on the device", async () => {
    const kept = new Map<string, ArrayBuffer>();
    const shelf = { get: async (k: string) => kept.get(k) ?? null, put: (k: string, d: ArrayBuffer) => void kept.set(k, d) };
    await new OwnTiles({ ...world().setup, shelf }).get("map", 15, 233 * 32 + 31, 403 * 32 + 31);
    const { asked, setup } = world({ own: () => Promise.reject(new TypeError("offline")), carto: () => Promise.reject(new TypeError("offline")) });
    const offline = new OwnTiles({ ...setup, shelf, note: { read: () => JSON.stringify(CURRENT), write: () => {} } });
    expect(read((await offline.get("map", 15, 233 * 32 + 31, 403 * 32 + 31)).data)).toBe("far down the file");
    expect(asked).toEqual(["/current.json"]);
  });
});

describe("when our storage doesn't answer", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it.each([
    ["is down", () => Promise.resolve(new Response(null, { status: 503 }))],
    ["can't be reached", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["sends something else", () => Promise.resolve(new Response("<html>"))],
  ])("CARTO's tiles come when it %s, and ours isn't asked again for a minute", async (_, own) => {
    const { asked, setup } = world({ own });
    const tiles = new OwnTiles(setup);
    for (let i = 0; i < 6; i++) expect((await tiles.get("map", 5, i, 12)).from).toBe("carto");
    const before = asked.length;
    await tiles.get("map", 5, 9, 12);
    expect(asked.slice(before)).toEqual(["https://carto.example/5/9/12"]);
  });

  it("comes back to ours after that minute", async () => {
    let down = true;
    const { setup } = world({ own: (url) => (down && !url.endsWith("current.json") ? Promise.resolve(new Response(null, { status: 500 })) : undefined) });
    const tiles = new OwnTiles(setup);
    for (let i = 0; i < 3; i++) await tiles.get("map", ...street);
    down = false;
    expect((await tiles.get("map", ...street)).from).toBe("carto");
    vi.advanceTimersByTime(60_001);
    expect((await tiles.get("map", ...street)).from).toBe("own");
  });

  it("asks CARTO too when it's slow, and takes who is first", async () => {
    const never = new Promise<Response>(() => {});
    const { asked, setup } = world({ own: (url) => (url.endsWith("current.json") ? undefined : never) });
    const got = new OwnTiles(setup).get("map", ...street);
    await vi.advanceTimersByTimeAsync(HEDGE_MS - 10);
    expect(asked.some((u) => u.includes("carto"))).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect((await got).from).toBe("carto");
  });

  it("doesn't take a busy phone or a thin line for a storage that's down: tiles that keep coming are waited for", async () => {
    // Ten at once, one after the other, half a second each.
    let line = Promise.resolve();
    const { asked, setup } = world({ own: (url) => (url.includes("/t/") ? (line = line.then(() => new Promise((r) => setTimeout(r, 500)))).then(() => new Response(words("ours"))) : undefined) });
    const tiles = new OwnTiles(setup);
    const first = Array.from({ length: 10 }, (_, i) => tiles.get("map", 5, i, 12));
    await vi.advanceTimersByTimeAsync(5100);
    expect((await Promise.all(first)).map((t) => t.from)).toEqual(Array(10).fill("own"));
    expect(asked.some((u) => u.includes("carto"))).toBe(false);
    // But nobody looks at an empty map for longer than LONGEST_MS.
    const many = Array.from({ length: 30 }, (_, i) => tiles.get("map", 5, i, 13));
    await vi.advanceTimersByTimeAsync(LONGEST_MS + 100);
    const all = (await Promise.all(many)).map((t) => t.from);
    expect(new Set(all.slice(0, 11))).toEqual(new Set(["own"]));
    expect(all.at(-1)).toBe("carto");
  });

  it("leaves a weak line to our tile for longer, and still asks CARTO when nothing comes", async () => {
    let comes = () => {};
    const { asked, setup } = world({ own: (url) => (url.endsWith("current.json") ? undefined : new Promise<Response>((r) => (comes = () => r(new Response(words("ours")))))) });
    const tiles = new OwnTiles({ ...setup, weak: () => true });
    const got = tiles.get("map", 5, 7, 12);
    await vi.advanceTimersByTimeAsync(4_500);
    expect(asked.some((u) => u.includes("carto"))).toBe(false);
    comes();
    await vi.advanceTimersByTimeAsync(100);
    expect((await got).from).toBe("own");
    const next = tiles.get("map", 5, 8, 12);
    await vi.advanceTimersByTimeAsync(11_100);
    expect((await next).from).toBe("carto");
  });

  it("looks at what has come before it gives up on ours, when the page itself was busy", async () => {
    let answer: (r: Response) => void = () => {};
    const { asked, setup } = world({ own: (url) => (url.includes("/t/") ? new Promise((r) => (answer = r)) : undefined) });
    const got = new OwnTiles(setup).get("map", 5, 7, 12);
    await vi.advanceTimersByTimeAsync(HEDGE_MS + 10);
    answer(new Response(words("ours")));
    await vi.advanceTimersByTimeAsync(100);
    expect((await got).from).toBe("own");
    expect(asked.some((u) => u.includes("carto"))).toBe(false);
  });

  it("still takes ours, however slow, when CARTO is the one that's gone", async () => {
    const { setup } = world({ own: (url) => (url.includes("/t/") ? new Promise((r) => setTimeout(() => r(new Response(words("late"))), 6000)) : undefined), carto: () => Promise.resolve(new Response(null, { status: 403 })) });
    const got = new OwnTiles(setup).get("map", 5, 7, 12);
    await vi.advanceTimersByTimeAsync(6100);
    expect(read((await got).data)).toBe("late");
  });

  it("fails when there's neither, so the map keeps what it has", async () => {
    const { setup } = world({ own: () => Promise.reject(new TypeError("offline")), carto: () => Promise.reject(new TypeError("offline")) });
    await expect(new OwnTiles(setup).get("map", 5, 7, 12)).rejects.toThrow("offline");
  });

  it("finds the new month when the one it knew is deleted", async () => {
    const old = { ...CURRENT, month: "2026-11" };
    const { setup } = world();
    const tiles = new OwnTiles({ ...setup, fetch: async (url, init) => (url.endsWith("current.json") && !newer ? new Response(JSON.stringify(old)) : setup.fetch(url, init)) });
    let newer = false;
    await tiles.month();
    newer = true;
    const notes: string[] = [];
    const fetch = tiles["setup"].fetch;
    tiles["setup"].fetch = (url, init) => (notes.push(url), fetch(url, init));
    // Four at once ask for the new month once, and nobody needs CARTO.
    expect((await Promise.all(Array.from({ length: 4 }, () => tiles.get("map", 5, 7, 12)))).map((t) => t.from)).toEqual(Array(4).fill("own"));
    expect(notes.filter((u) => u.endsWith("current.json"))).toHaveLength(1);
    expect(notes.some((u) => u.includes("carto"))).toBe(false);
  });

  it("doesn't ask for the month again and again when a file is just missing", async () => {
    const { asked, setup } = world();
    const tiles = new OwnTiles(setup);
    for (let i = 0; i < 3; i++) expect((await tiles.get("map", 5, i, 9)).from).toBe("carto");
    expect(asked.filter((u) => u === "/current.json")).toHaveLength(2);
  });

  it("fails when the line hangs, and works again as soon as it does", async () => {
    let hangs = true;
    const good = world();
    const hang = (signal?: AbortSignal | null) => new Promise<never>((_, no) => signal?.addEventListener("abort", () => no(new DOMException("stopped", "AbortError"))));
    const tiles = new OwnTiles({ ...good.setup, fetch: (url, init) => (hangs ? hang() : good.setup.fetch(url, init)), carto: (signal) => (hangs ? hang(signal) : good.setup.carto()) });
    const got = [tiles.get("map", 5, 7, 12), tiles.get("map", ...street)].map((t) => t.then(() => "came", () => "failed"));
    await vi.advanceTimersByTimeAsync(GIVE_UP_MS + 100);
    expect(await Promise.all(got)).toEqual(["failed", "failed"]);
    // CARTO was asked a little later, and is given up on as much later.
    await vi.advanceTimersByTimeAsync(HEDGE_MS + 100);
    hangs = false;
    expect((await tiles.get("map", 5, 7, 12)).from).toBe("carto");
    await vi.advanceTimersByTimeAsync(60_001);
    expect((await tiles.get("map", 5, 7, 12)).from).toBe("own");
  });

  it("waits for a large tile on a thin line, as long as it keeps coming", async () => {
    const whole = words("a large tile");
    const { setup } = world({ own: () => Promise.reject(new TypeError("gone")), carto: async () => new Response(new ReadableStream({ async pull(c) { await new Promise((r) => setTimeout(r, 5000)); const at = sent++; if (at < whole.length) c.enqueue(whole.slice(at, at + 1)); else c.close(); } })) });
    let sent = 0;
    const got = new OwnTiles(setup).get("map", 5, 7, 12);
    await vi.advanceTimersByTimeAsync(80_000);
    expect(read((await got).data)).toBe("a large tile");
  });

  it("asks ours during its rest when CARTO fails or hangs", async () => {
    for (const carto of [() => Promise.reject(new TypeError("blocked")), () => new Promise<Response>(() => {})]) {
      let down = true;
      const { setup } = world({ own: (url) => (down && !url.endsWith("current.json") ? Promise.resolve(new Response(null, { status: 429 })) : undefined), carto: () => (down ? Promise.resolve(new Response(words("carto's"))) : carto()) });
      const tiles = new OwnTiles(setup);
      for (let i = 0; i < 3; i++) await tiles.get("map", ...street);
      down = false;
      const got = tiles.get("map", ...street);
      await vi.advanceTimersByTimeAsync(HEDGE_MS + 100);
      expect((await got).from).toBe("own");
      expect((await tiles.get("map", 5, 7, 12)).from).toBe("own");
    }
  });

  it("stops asking for a tile nobody needs anymore, and doesn't count that as a failure", async () => {
    const { asked, setup } = world({ own: (url) => (url.includes("/t/") ? new Promise((_, no) => setTimeout(() => no(new DOMException("stopped", "AbortError")), 50)) : undefined) });
    const tiles = new OwnTiles(setup);
    for (let i = 0; i < 4; i++) {
      const stop = new AbortController();
      const got = tiles.get("map", 5, 7, 12, stop.signal);
      const over = expect(got).rejects.toThrow();
      await vi.advanceTimersByTimeAsync(10);
      stop.abort();
      await vi.advanceTimersByTimeAsync(100);
      await over;
    }
    expect(asked.some((u) => u.includes("carto"))).toBe(false);
    expect((await tiles.get("map", ...street)).from).toBe("own");
  });
});

describe("which squares there are", () => {
  it("knows each one, and the tiles farther out they are in", () => {
    const { cover } = CURRENT;
    expect(covers(cover, CELL)).toBe(true);
    for (const c of [[232, 403], [233, 402], [235, 403], [0, 0]] as const) expect(covers(cover, c)).toBe(false);
    expect([coversTile(cover, 8, 0, 0), coversTile(cover, 9, 116, 201), coversTile(cover, 9, 118, 201), coversTile(cover, 15, ...[233 * 32 + 31, 403 * 32] as const)]).toEqual([true, true, false, true]);
  });
  it("takes no note that isn't whole", () => {
    expect(readCurrent(JSON.parse(JSON.stringify(CURRENT)))).toEqual(CURRENT);
    for (const bad of [null, {}, { ...CURRENT, version: 2 }, { ...CURRENT, month: "../x" }, { ...CURRENT, cover: { "1-1": "zz" } }, { ...CURRENT, houses: undefined }]) expect(readCurrent(bad)).toBeNull();
  });
});

describe("the switch", () => {
  it("is on for all unless somebody turns it off here, and off for all is off", () => {
    expect(ownMapWanted("", null, false).on).toBe(false);
    expect(ownMapWanted("?ownmap=on", "off", true)).toEqual({ on: true, save: "on" });
    expect(ownMapWanted("?mode=radar", "on", false)).toEqual({ on: false, save: null });
    expect(ownMapWanted("?ownmap=yes", null, false)).toEqual({ on: false, save: null });
    expect(ownMapWanted("", null, true).on).toBe(true);
    expect(ownMapWanted("", "off", true).on).toBe(false);
    expect(ownMapWanted("?ownmap=off", "on", true)).toEqual({ on: false, save: "off" });
  });
});
