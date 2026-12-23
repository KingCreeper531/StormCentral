import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { decodedFrame, decodedValueAt, holdDecodes, jobKey, peekDecoded, requestDecode, type DecodeJob } from "./client";
import { parseLevel3 } from "./level3";
import type { DecodeRequest } from "./protocol";
import { azimuthIndex, levelAt } from "./sweep";

const sweep = parseLevel3(new Uint8Array(readFileSync(join(__dirname, "__fixtures__", "TLX_N0C_2026_10_19_15_52_10"))));

/** Decodes held back until the test lets them finish. */
const slow = new Map<string, () => void>();

/** URLs that fail to decode, and how many times each was asked for. */
const failing = new Set<string>();
const asked = new Map<string, number>();

/** Which worker got what. */
const jobsOf = new Map<FakeWorker, string[]>();

/** The decode worker, answering at once (or when let go, for URLs starting "slow"). */
class FakeWorker {
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: unknown = null;
  postMessage(req: DecodeRequest) {
    const url = req.kind === "l2chunks" ? req.urls.at(-1)! : "url" in req ? req.url : "";
    asked.set(url, (asked.get(url) ?? 0) + 1);
    jobsOf.set(this, [...(jobsOf.get(this) ?? []), req.kind === "l2chunks" ? req.urls[0]! : url]);
    const result = failing.has(url) ? { ok: false, error: "Download failed" } : { ok: true, sweep, colors: new Uint8Array(4), cuts: [], complete: req.kind !== "l2chunks" };
    const answer = () => this.onmessage?.({ data: { id: req.id, ...result } } as MessageEvent);
    if (url.startsWith("slow")) slow.set(url, answer);
    else queueMicrotask(answer);
  }
  terminate() {}
}

const job = (url: string): DecodeJob => ({ kind: "l3", url, scale: "ref" });
const state = (url: string) => peekDecoded(jobKey(job(url)))?.state;
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("decoded frame cache", () => {
  beforeAll(() => vi.stubGlobal("Worker", FakeWorker));
  afterAll(() => vi.unstubAllGlobals());

  it("asks one worker for everything from a volume, and spreads the volumes", async () => {
    vi.stubGlobal("navigator", { hardwareConcurrency: 8 });
    const l2 = (url: string, moment: "REF" | "VEL", angle: number): DecodeJob => ({ kind: "l2", url, moment, angle, scale: "ref" });
    const volumes = Array.from({ length: 9 }, (_, i) => `volume${i}`);
    for (const url of volumes) {
      requestDecode(l2(url, "REF", 0.5));
      requestDecode(l2(url, "VEL", 0.5));
    }
    for (const url of volumes.toReversed()) requestDecode(l2(url, "REF", 1.3));
    requestDecode({ kind: "l2chunks", urls: ["scan/1", "scan/2"], moment: "REF", angle: 0.5, scale: "ref" });
    requestDecode({ kind: "l2chunks", urls: ["scan/1", "scan/2", "scan/3"], moment: "REF", angle: 0.5, scale: "ref" });
    await settle();
    const homes = [...jobsOf.values()].map((urls) => new Set(urls.filter((u) => /^(volume|scan)/.test(u))));
    expect(homes).toHaveLength(3);
    for (const url of [...volumes, "scan/1"]) expect(homes.filter((h) => h.has(url))).toHaveLength(1);
    expect(homes.map((h) => h.size).sort()).toEqual([3, 3, 4]);
  });

  it("keeps the frames a pane shows while other panes decode theirs", async () => {
    const shown = Array.from({ length: 10 }, (_, i) => job(`shown${i}`));
    const release = holdDecodes(shown);
    await settle();
    for (let i = 0; i < 120; i++) {
      requestDecode(job(`other${i}`));
      await settle();
    }
    expect(shown.map((j) => peekDecoded(jobKey(j))?.state)).toEqual(Array(10).fill("done"));
    // The others are still bounded: the oldest are gone.
    expect(state("other0")).toBeUndefined();
    expect(state("other119")).toBe("done");
    // Let go, they're ordinary old frames again.
    release();
    requestDecode(job("other120"));
    expect(state("shown0")).toBeUndefined();
  });

  it("keeps the frames a pane's next list shares with its last, however full the cache", async () => {
    const releaseOthers = holdDecodes(Array.from({ length: 85 }, (_, i) => job(`busy${i}`)));
    const list = (from: number) => Array.from({ length: 10 }, (_, i) => job(`loop${from + i}`));
    const release = holdDecodes(list(0));
    await settle();
    // A new scan: the list moves on by one (React lets go of the old list, then holds the new one).
    release();
    const releaseNext = holdDecodes(list(1));
    expect(list(1).slice(0, 9).map((j) => peekDecoded(jobKey(j))?.state)).toEqual(Array(9).fill("done"));
    expect(state("loop0")).toBeUndefined();
    releaseNext();
    releaseOthers();
  });

  it("never drops a decode still in flight", async () => {
    requestDecode(job("slow-1"));
    for (let i = 0; i < 120; i++) {
      requestDecode(job(`more${i}`));
      await settle();
    }
    expect(state("slow-1")).toBe("pending");
    slow.get("slow-1")!();
    await settle();
    expect(state("slow-1")).toBe("done");
  });

  it("keeps showing a live sweep's last frame while its newer chunks decode", async () => {
    const live = (...urls: string[]): DecodeJob => ({ kind: "l2chunks", urls, moment: "REF", angle: 0.5, scale: "ref" });
    const first = live("chunk-1");
    const next = live("chunk-1", "slow-chunk-2");
    requestDecode(first);
    await settle();
    requestDecode(next);
    expect(peekDecoded(jobKey(next))?.state).toBe("pending");
    expect(decodedFrame(next)?.key).toBe(jobKey(first));
    slow.get("slow-chunk-2")!();
    await settle();
    expect(decodedFrame(next)?.key).toBe(jobKey(next));
    // Another tilt of the same volume isn't a stand-in.
    expect(decodedFrame({ ...next, angle: 1.5 } as DecodeJob)).toBeNull();
  });

  it("keeps that last frame up when the newer chunks fail, until they decode", async () => {
    vi.useFakeTimers();
    const live = (...urls: string[]): DecodeJob => ({ kind: "l2chunks", urls, moment: "REF", angle: 0.9, scale: "ref" });
    const first = live("part-1");
    const next = live("part-1", "part-2");
    const release = holdDecodes([first]);
    await vi.advanceTimersByTimeAsync(0);
    failing.add("part-2");
    const releaseNext = holdDecodes([next]);
    release();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(peekDecoded(jobKey(next))?.state).toBe("error");
    expect(decodedFrame(next)?.key).toBe(jobKey(first));
    failing.delete("part-2");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(decodedFrame(next)?.key).toBe(jobKey(next));
    releaseNext();
    vi.useRealTimers();
  });

  it("tries a failed frame again while a pane shows it, a few times at most", async () => {
    vi.useFakeTimers();
    const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
    failing.add("flaky").add("gone");
    const release = holdDecodes([job("flaky"), job("gone")]);
    await tick(0);
    expect(state("flaky")).toBe("error");
    failing.delete("flaky");
    await tick(61_000);
    expect(state("flaky")).toBe("done");
    await tick(60 * 60_000);
    expect(asked.get("gone")).toBe(4);
    release();
    vi.useRealTimers();
  });

  it("lets everything decoded go once nothing has shown it for a minute", async () => {
    vi.useFakeTimers();
    const release = holdDecodes([job("resting")]);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(state("resting")).toBe("done");
    release();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(state("resting")).toBe("done");
    await vi.advanceTimersByTimeAsync(31_000);
    expect(state("resting")).toBeUndefined();
    // And it decodes again when asked.
    holdDecodes([job("resting")]);
    await vi.advanceTimersByTimeAsync(0);
    expect(state("resting")).toBe("done");
    vi.useRealTimers();
  });

  describe("the newest picture first", () => {
    const l2 = (url: string, angle = 0.5): DecodeJob => ({ kind: "l2", url, moment: "REF", angle, scale: "ref" });
    /** The addresses asked for since the last time. */
    let seen = new Map<string, number>();
    const askedNow = () => {
      const fresh = [...asked].filter(([url, n]) => n > (seen.get(url) ?? 0)).map(([url]) => url);
      seen = new Map(asked);
      return fresh;
    };
    beforeEach(askedNow);

    it("downloads a loop's newest volume before the others, which then come newest first", async () => {
      const release = holdDecodes(["n1", "n2", "n3", "slow-n4"].map((u) => l2(u)));
      await settle();
      expect(askedNow()).toEqual(["slow-n4"]);
      slow.get("slow-n4")!();
      await settle();
      expect(askedNow()).toEqual(["n3", "n2", "n1"]);
      await settle();
      expect(peekDecoded(jobKey(l2("n1")))?.state).toBe("done");
      release();
    });

    it("leaves out the volumes nothing shows anymore when their turn comes", async () => {
      // The archive's list is there first, then the real-time one: the loop moves on by two scans.
      const release = holdDecodes(["left1", "left2", "left3", "slow-left4"].map((u) => l2(u)));
      release();
      const releaseNext = holdDecodes(["left3", "slow-left4", "left5", "slow-left6"].map((u) => l2(u)));
      expect(askedNow()).toEqual(["slow-left4", "slow-left6"]);
      // The rest wait for the newest there is now.
      slow.get("slow-left4")!();
      await settle();
      expect(askedNow()).toEqual([]);
      slow.get("slow-left6")!();
      await settle();
      expect(askedNow()).toEqual(["left5", "left3"]);
      releaseNext();
      // Another tilt before the first one's newest scan has arrived.
      const releaseLow = holdDecodes(["tilt1", "slow-tilt2"].map((u) => l2(u)));
      releaseLow();
      slow.get("slow-tilt2")!();
      await settle();
      expect(askedNow()).toEqual(["slow-tilt2"]);
    });

    it("doesn't wait for one that fails", async () => {
      failing.add("bad2");
      const release = holdDecodes(["bad1", "bad2"].map((u) => l2(u)));
      await settle();
      expect(askedNow()).toEqual(["bad2", "bad1"]);
      release();
    });

    it("waits by how fast the connection is: until it's there, or a short head start", async () => {
      vi.useFakeTimers();
      const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
      /** Shows a loop of two whose newest volume takes `ms`, and tells how long the other waited. */
      const waited = async (name: string, ms: number, angle = 0.5) => {
        const newest = `slow-${name}`;
        slow.delete(newest);
        const release = holdDecodes([l2(`${name}-older`, angle), l2(newest, angle)]);
        askedNow();
        let after = -1;
        for (let t = 0; t <= 6_000; t += 50) {
          if (t === ms) slow.get(newest)!();
          await tick(0);
          if (after < 0 && askedNow().includes(`${name}-older`)) after = t;
          await tick(50);
        }
        release();
        return after;
      };
      await waited("before", 2_000);
      // Slow: the newest alone until it's there, however fast its other products come from the volume that's open.
      expect(await waited("a", 1_200)).toBe(1_200);
      expect(await waited("a", 100, 0.9)).toBe(100);
      expect(await waited("b", 5_000)).toBe(4_000);
      // Fast, which shows once: the next loop's others follow after a moment.
      expect(await waited("c", 500)).toBe(500);
      expect(await waited("d", 500)).toBe(150);
      expect(await waited("d", 500, 0.9)).toBe(150);
      // Slow after all.
      expect(await waited("e", 1_500)).toBe(150);
      expect(await waited("f", 1_500)).toBe(1_500);
      vi.useRealTimers();
    });

    it("holds back nothing that another panel shows as its newest, or that's there already", async () => {
      const releaseA = holdDecodes(["own1", "own2"].map((u) => l2(u)));
      await settle();
      askedNow();
      const releaseB = holdDecodes(["own1", "own2", "own3", "slow-own4"].map((u) => l2(u)));
      expect(peekDecoded(jobKey(l2("own1")))?.state).toBe("done");
      const releaseC = holdDecodes([l2("own3")]);
      expect(askedNow()).toEqual(["slow-own4", "own3"]);
      slow.get("slow-own4")!();
      await settle();
      expect(askedNow()).toEqual([]);
      for (const release of [releaseA, releaseB, releaseC]) release();
    });

    it("asks for the small Level III files all at once, newest first", async () => {
      const release = holdDecodes(["small1", "small2", "slow-small3"].map(job));
      expect(askedNow()).toEqual(["slow-small3", "small2", "small1"]);
      release();
    });
  });

  it("reads exact values from the frame's own sweep", () => {
    const lon = sweep.lon + 50 / (111.195 * Math.cos((sweep.lat * Math.PI) / 180));
    const lvl = levelAt(sweep, sweep.lat, lon, azimuthIndex(sweep));
    const r = decodedValueAt(sweep, sweep.lat, lon);
    const sp = sweep.special.find((s) => s.level === lvl);
    expect(r).toEqual(sp ? { value: null, special: sp.label } : { value: Number.isNaN(sweep.table[lvl]!) ? null : sweep.table[lvl], special: null });
    expect(decodedValueAt(sweep, sweep.lat + 10, sweep.lon)).toBeNull();
  });
});
