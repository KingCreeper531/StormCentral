import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chunkVolume, finishedVolumes, joinVolumes, L2_CHUNKS_BUCKET, liveVolumes, newestCandidates, nextVolume, parseChunkKey, parseFiles, prevVolume, volumeName, type ChunkVolume, type RemoteFile } from "./aws";

describe("real-time Level II chunks", () => {
  it("reads chunk keys", () => {
    expect(parseChunkKey("KTLX/893/20261020-181800-001-S")).toEqual({ volume: 893, time: Date.UTC(2026, 9, 20, 18, 18, 0), seq: 1, kind: "S" });
    expect(parseChunkKey("KTLX/7/20261020-181800-055-E")?.kind).toBe("E");
    expect(parseChunkKey("KTLX/893/")).toBeNull();
    expect(parseChunkKey("2026/10/20/KTLX/KTLX20261020_181800_V06")).toBeNull();
  });

  it("takes the unbroken run of a volume's chunks, from its start", () => {
    const k = (seq: number, kind = "I", time = "20261020-181800", vol = 893) => `KTLX/${vol}/${time}-${String(seq).padStart(3, "0")}-${kind}`;
    const v = chunkVolume([k(2), k(1, "S"), k(3)]);
    expect(v).toEqual({ volume: 893, time: Date.UTC(2026, 9, 20, 18, 18), urls: [1, 2, 3].map((n) => `${L2_CHUNKS_BUCKET}/${k(n, n === 1 ? "S" : "I")}`), done: false });
    // A late chunk leaves a hole: only what comes before it.
    expect(chunkVolume([k(1, "S"), k(2), k(4)])?.urls).toHaveLength(2);
    expect(chunkVolume([k(1, "S"), k(2), k(3, "E")])?.done).toBe(true);
    // Nothing to decode without the start chunk.
    expect(chunkVolume([k(2), k(3)])).toBeNull();
    expect(chunkVolume([])).toBeNull();
    // The number reused by a newer scan: only the newer one.
    expect(chunkVolume([k(1, "S", "20261017-120000"), k(2, "I", "20261017-120000"), k(1, "S")])?.urls).toEqual([`${L2_CHUNKS_BUCKET}/${k(1, "S")}`]);
  });

  it("counts volumes 1 to 999 and around again", () => {
    expect(nextVolume(998)).toBe(999);
    expect(nextVolume(999)).toBe(1);
    expect(prevVolume(1)).toBe(999);
    expect(prevVolume(500)).toBe(499);
  });

  it("narrows the newest volume to the ends of the biggest gaps", () => {
    // Today's run 527–893, strays from earlier days at 269, 418 and 496.
    const v = [269, ...Array.from({ length: 81 }, (_, i) => 322 + i), 418, 496, ...Array.from({ length: 367 }, (_, i) => 527 + i)];
    expect(newestCandidates(v)).toContain(893);
    expect(newestCandidates(v, 1)).toEqual([893]);
    // Wrapped: the newest is just past 999.
    expect(newestCandidates([995, 996, 997, 998, 999, 1, 2, 3], 1)).toEqual([3]);
  });
});

describe("liveVolumes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("finds the volume being scanned, then follows it with small listings", async () => {
    const keys = (vol: number, time: string, n: number, done: boolean) =>
      Array.from({ length: n }, (_, i) => `KTEST/${vol}/${time}-${String(i + 1).padStart(3, "0")}-${i === 0 ? "S" : done && i === n - 1 ? "E" : "I"}`);
    const bucket: Record<number, string[]> = {
      100: keys(100, "20261017-120000", 1, false), // a stray from days ago
      998: keys(998, "20261020-180000", 55, true),
      999: keys(999, "20261020-180500", 55, true),
      1: keys(1, "20261020-181000", 12, false),
    };
    const xml = (ks: string[]) => `<ListBucketResult>${ks.map((k) => `<Contents><Key>${k}</Key></Contents>`).join("")}</ListBucketResult>`;
    const requests: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const u = new URL(url);
      const prefix = u.searchParams.get("prefix")!;
      requests.push(prefix + (u.searchParams.get("delimiter") ? " (volumes)" : ""));
      if (u.searchParams.get("delimiter")) return new Response(`<ListBucketResult>${Object.keys(bucket).map((v) => `<CommonPrefixes><Prefix>KTEST/${v}/</Prefix></CommonPrefixes>`).join("")}</ListBucketResult>`);
      return new Response(xml(bucket[Number(prefix.split("/")[1])] ?? []));
    });

    const first = await liveVolumes("KTEST", 3);
    expect(first.map((v) => [v.volume, v.urls.length, v.done])).toEqual([
      [998, 55, true],
      [999, 55, true],
      [1, 12, false],
    ]);

    // The scan goes on and the next volume starts.
    bucket[1] = keys(1, "20261020-181000", 55, true);
    bucket[2] = keys(2, "20261020-181500", 3, false);
    requests.length = 0;
    const next = await liveVolumes("KTEST", 3);
    expect(next.map((v) => [v.volume, v.urls.length, v.done])).toEqual([
      [999, 55, true],
      [1, 55, true],
      [2, 3, false],
    ]);
    // No volume listing again, and finished volumes aren't listed again.
    expect(requests).toEqual(["KTEST/2/", "KTEST/3/", "KTEST/1/"]);
  });

  it("finds the newest volume again when the radar skips a number", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const keys = (vol: number, time: string, n: number, done: boolean) =>
        Array.from({ length: n }, (_, i) => `KSKIP/${vol}/${time}-${String(i + 1).padStart(3, "0")}-${i === 0 ? "S" : done && i === n - 1 ? "E" : "I"}`);
      const bucket: Record<number, string[]> = {
        9: keys(9, "20261020-175500", 55, true),
        10: keys(10, "20261020-180000", 20, false),
      };
      vi.stubGlobal("fetch", async (url: string) => {
        const u = new URL(url);
        const prefix = u.searchParams.get("prefix")!;
        if (u.searchParams.get("delimiter")) return new Response(Object.keys(bucket).map((v) => `<Prefix>KSKIP/${v}/</Prefix>`).join(""));
        return new Response((bucket[Number(prefix.split("/")[1])] ?? []).map((k) => `<Key>${k}</Key>`).join(""));
      });
      vi.setSystemTime(Date.UTC(2026, 9, 20, 18, 2));
      expect((await liveVolumes("KSKIP", 3)).map((v) => v.volume)).toEqual([9, 10]);

      // Volume 11 never comes: the radar went on at 12.
      bucket[10] = keys(10, "20261020-180000", 55, true);
      bucket[12] = keys(12, "20261020-180600", 55, true);
      bucket[13] = keys(13, "20261020-181200", 8, false);
      vi.setSystemTime(Date.UTC(2026, 9, 20, 18, 14));
      expect((await liveVolumes("KSKIP", 3)).map((v) => v.volume)).toEqual([12, 13]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("a radar's finished volumes", () => {
  const minute = 60_000;
  const start = Date.UTC(2026, 9, 20, 18);
  const file = (time: number): RemoteFile => ({ key: "", url: `archive/${time}`, time, bytes: 9e6 });
  const chunks = (volume: number, time: number, done = true): ChunkVolume => ({ volume, time, urls: [`chunks/${volume}/1`, `chunks/${volume}/2`], done, bytes: 7e6 });

  it("takes a file's size from the listing", () => {
    expect(parseFiles("<Contents><Key>a/b_V06</Key><Size>1234</Size></Contents><Contents><Key>c</Key></Contents>")).toEqual([
      { key: "a/b_V06", bytes: 1234 },
      { key: "c", bytes: 0 },
    ]);
    const keys = ["KTLX/5/20261020-180000-001-S", "KTLX/5/20261020-180000-002-E"];
    expect(chunkVolume(keys, new Map([[keys[0]!, 100], [keys[1]!, 20]]))).toMatchObject({ done: true, bytes: 120 });
  });

  it("adds the live ones that the archive doesn't have yet", () => {
    // The archive's times are a few seconds off the chunks'.
    const all = joinVolumes([file(start), file(start + 5 * minute)], [chunks(7, start + 5 * minute + 4000), chunks(8, start + 10 * minute), chunks(9, start + 15 * minute, false)]);
    expect(all.map((v) => [volumeName(v.files), v.bytes, v.done])).toEqual([
      [`archive/${start}`, 9e6, true],
      [`archive/${start + 5 * minute}`, 9e6, true],
      ["chunks/8/1", 7e6, true],
      ["chunks/9/1", 7e6, false],
    ]);
  });

  describe("asked for", () => {
    beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: start + 12 * minute }));
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });
    const chunkKeys = (icao: string, volume: number, time: string, n: number, done: boolean) => Array.from({ length: n }, (_, i) => `${icao}/${volume}/${time}-${String(i + 1).padStart(3, "0")}-${i === 0 ? "S" : done && i === n - 1 ? "E" : "I"}`);
    const listing = (keys: string[]) => keys.map((k) => `<Key>${k}</Key><Size>10</Size>`).join("");
    /** Both buckets; one that's null refuses. */
    const buckets = (icao: string, archive: string[] | null, live: Record<number, string[]> | null) => {
      const asked: string[] = [];
      vi.stubGlobal("fetch", async (url: string) => {
        asked.push(url);
        const prefix = new URL(url).searchParams.get("prefix")!;
        if (!url.includes("-chunks")) return archive ? new Response(listing(archive.filter((k) => k.startsWith(prefix)))) : new Response("", { status: 503 });
        if (!live) return new Response("", { status: 503 });
        if (url.includes("delimiter")) return new Response(Object.keys(live).map((v) => `<Prefix>${icao}/${v}/</Prefix>`).join(""));
        return new Response(listing(live[Number(prefix.split("/")[1])] ?? []));
      });
      return asked;
    };
    const names = (all: Awaited<ReturnType<typeof finishedVolumes>>) => all.map((v) => volumeName(v.files).replace(/.*amazonaws\.com\//, ""));

    it("leaves out the one being scanned, and does with one bucket when the other doesn't answer", async () => {
      const archive = ["2026/10/20/KONE/KONE20261020_180000_V06"];
      const live = { 4: chunkKeys("KONE", 4, "20261020-180500", 3, true), 5: chunkKeys("KONE", 5, "20261020-181000", 2, false) };
      buckets("KONE", archive, live);
      expect(names(await finishedVolumes("KONE", 45, null))).toEqual([archive[0], live[4][0]]);
      buckets("KTWO", null, { 4: chunkKeys("KTWO", 4, "20261020-180500", 3, true), 5: chunkKeys("KTWO", 5, "20261020-181000", 2, false) });
      expect(names(await finishedVolumes("KTWO", 45, null))).toEqual(["KTWO/4/20261020-180500-001-S"]);
      buckets("KTRE", ["2026/10/20/KTRE/KTRE20261020_180000_V06"], null);
      expect(names(await finishedVolumes("KTRE", 45, null))).toHaveLength(1);
      buckets("KFOR", null, null);
      await expect(finishedVolumes("KFOR", 45, null)).rejects.toThrow("503");
    });

    it("only asks the archive when looking back", async () => {
      const asked = buckets("KONE", ["2026/10/20/KONE/KONE20261020_170000_V06", "2026/10/20/KONE/KONE20261020_173000_V06", "2026/10/20/KONE/KONE20261020_174500_V06"], null);
      expect(names(await finishedVolumes("KONE", 45, start - 20 * minute))).toEqual(["2026/10/20/KONE/KONE20261020_170000_V06", "2026/10/20/KONE/KONE20261020_173000_V06"]);
      expect(asked.every((u) => !u.includes("-chunks"))).toBe(true);
    });
  });
});
