import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { decodedFrame, decodedValueAt, holdDecodes, jobKey, peekDecoded, requestDecode, subscribeDecoded, type DecodeJob } from "./client";
import { parseLevel3 } from "./level3";
import type { DecodeRequest } from "./protocol";
import { azimuthIndex, type Sweep } from "./sweep";
import { levelAt } from "./sweep-read";

const sweep = parseLevel3(new Uint8Array(readFileSync(join(__dirname, "__fixtures__", "TLX_N0C_2026_10_19_15_52_10"))));

/** Decodes held back until the test lets them finish. */
const slow = new Map<string, () => void>();

/** URLs that fail to decode, and how many times each was asked for. */
const failing = new Set<string>();
/** Volumes that don't have the tilt (yet). */
const without = new Set<string>();
const asked = new Map<string, number>();

/** Sends a picture's second answer. */
const folds = new Map<string, (r: object) => void>();
/** The volumes nobody was looking at when they were asked for. */
const patient = new Set<string>();
/** Chunks that end their sweep. */
const whole = new Set<string>();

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
    const result = without.has(url) ? { ok: false, error: "No such cut in this volume", empty: true, cuts: [0.5] } : failing.has(url) ? { ok: false, error: "Download failed" } : { ok: true, sweep, colors: new Uint8Array(4), cuts: [], complete: req.kind !== "l2chunks" || whole.has(url) };
    // Velocity pictures from "wind…" get the weather service's folds once the test sends them.
    const more = result.ok && url.startsWith("wind");
    if (more) folds.set(url, (r) => this.onmessage?.({ data: { id: req.id, later: true, ...r } } as MessageEvent));
    if ("patient" in req && req.patient) patient.add(url);
    const answer = () => this.onmessage?.({ data: { id: req.id, ...result, ...(more && { more }) } } as MessageEvent);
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

  it("keeps a live sweep's frame up until its finished volume is decoded", async () => {
    const wind = { moment: "VEL", angle: 0.5, scale: "vel", dealias: true } as const;
    const live: DecodeJob = { kind: "l2chunks", urls: ["https://chunks/KSRX/549/20261224-014113-001-S"], ...wind };
    const file = (name: string): Extract<DecodeJob, { kind: "l2" }> => ({ kind: "l2", url: `slow://archive/2026/12/24/KSRX/${name}_V06`, ...wind });
    whole.add(live.urls[0]!);
    const release = holdDecodes([live]);
    await settle();
    const same = file("KSRX20261224_014113");
    const releaseFile = holdDecodes([same]);
    release();
    expect(peekDecoded(jobKey(same))?.state).toBe("pending");
    expect(decodedFrame(same)?.key).toBe(jobKey(live));
    // Nobody waits for it, so it may wait for the weather service's folds.
    expect(patient.has(same.url)).toBe(true);
    slow.get(same.url)!();
    await settle();
    expect(decodedFrame(same)?.key).toBe(jobKey(same));
    // Not for another scan, tilt or product.
    for (const other of [file("KSRX20261224_014942"), { ...same, angle: 1.3 }, { ...same, dealias: false }]) expect(decodedFrame(other)).toBeNull();
    releaseFile();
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

  it("shows a velocity picture at once, and again under another name when the weather service's folds change it", async () => {
    const wind = (url: string): DecodeJob => ({ kind: "l2", url, moment: "VEL", angle: 0.5, scale: "vel", dealias: true });
    const release = holdDecodes([wind("wind-1"), wind("wind-2"), wind("wind-3")]);
    await settle();
    await settle();
    // Only the newest one is looked at.
    expect([...patient].filter((u) => u.startsWith("wind")).sort()).toEqual(["wind-1", "wind-2"]);
    const first = decodedFrame(wind("wind-3"))!;
    expect(first.id).toBe(jobKey(wind("wind-3")));
    expect(first.windCheck).toBe("running");
    let told = 0;
    const stop = subscribeDecoded(() => told++);
    const better = { ...sweep, elevation: 0.48 };
    folds.get("wind-3")!({ ok: true, sweep: better, colors: new Uint8Array(4), cuts: [], complete: true });
    const second = decodedFrame(wind("wind-3"))!;
    expect(told).toBe(1);
    expect(second.sweep).toBe(better);
    expect(second.key).toBe(first.key);
    expect(second.id).not.toBe(first.id);
    expect(second.windCheck).toBeUndefined();
    // Nothing to change: the same picture under the same name, but now it's certain.
    const before = decodedFrame(wind("wind-2"))!;
    folds.get("wind-2")!({ ok: false, error: "No other folds" });
    expect(decodedFrame(wind("wind-2"))).toEqual({ ...before, windCheck: undefined });
    expect(before.windCheck).toBe("running");
    // There's nothing to compare them with, as it turns out.
    folds.get("wind-1")!({ ok: false, error: "No other folds", unchecked: true });
    expect(decodedFrame(wind("wind-1"))!.windCheck).toBe("none");
    expect(told).toBe(3);
    // A second answer that comes twice does nothing either.
    folds.get("wind-3")!({ ok: true, sweep, colors: new Uint8Array(4), cuts: [], complete: true });
    expect(decodedFrame(wind("wind-3"))).toBe(second);
    stop();
    release();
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

    it("lets the next newest go first when the scan under way hasn't reached this tilt yet", async () => {
      without.add("slow-under-way");
      const live: DecodeJob = { kind: "l2chunks", urls: ["slow-under-way"], moment: "REF", angle: 4, scale: "ref" };
      const release = holdDecodes([...["w1", "w2", "slow-w3"].map((u) => l2(u, 4)), live]);
      expect(askedNow()).toEqual(["slow-under-way"]);
      slow.get("slow-under-way")!();
      await settle();
      expect(askedNow()).toEqual(["slow-w3"]);
      slow.get("slow-w3")!();
      await settle();
      expect(askedNow()).toEqual(["w2", "w1"]);
      release();
    });

    it("lets no other go alone in its place when the picture before it is there already, or on its way", async () => {
      const live = (url: string): DecodeJob => ({ kind: "l2chunks", urls: [url], moment: "REF", angle: 4, scale: "ref" });
      const loop = (name: string) => ["1", "2", "3"].map((n) => l2(name + n, 4));
      without.add("slow-none1").add("slow-none2");

      // The finished scans are listed sooner than the one under way.
      const before = holdDecodes([l2("there4", 4)]);
      await settle();
      askedNow();
      const release = holdDecodes([...loop("slow-there"), l2("there4", 4), live("slow-none1")]);
      expect(askedNow()).toEqual(["slow-none1"]);
      slow.get("slow-none1")!();
      await settle();
      expect(askedNow()).toEqual(["slow-there3", "slow-there2", "slow-there1"]);

      const under = holdDecodes([l2("slow-coming4", 4)]);
      askedNow();
      const releaseB = holdDecodes([...loop("coming"), l2("slow-coming4", 4), live("slow-none2")]);
      expect(askedNow()).toEqual(["slow-none2"]);
      slow.get("slow-none2")!();
      await settle();
      expect(askedNow()).toEqual([]);
      slow.get("slow-coming4")!();
      await settle();
      expect(askedNow()).toEqual(["coming3", "coming2", "coming1"]);
      for (const r of [before, release, under, releaseB]) r();
    });

    it("asks for another one first when told to (the scan a stopped loop stands on)", async () => {
      const release = holdDecodes(["s1", "slow-s2", "s3", "s4"].map((u) => l2(u)), 1);
      await settle();
      expect(askedNow()).toEqual(["slow-s2"]);
      slow.get("slow-s2")!();
      await settle();
      expect(askedNow()).toEqual(["s4", "s3", "s1"]);
      release();
    });

    it("drops a loop's oldest picture first when there are too many", async () => {
      const loop = ["d1", "d2", "d3", "slow-d4"].map((u) => l2(u));
      const release = holdDecodes(loop);
      slow.get("slow-d4")!();
      await settle();
      release();
      const left = () => loop.filter((j) => peekDecoded(jobKey(j))).length;
      const gone: number[] = [];
      for (let i = 0; i < 200 && left(); i++) {
        requestDecode(job(`push${i}`));
        await settle();
        loop.forEach((j, k) => !peekDecoded(jobKey(j)) && !gone.includes(k) && gone.push(k));
      }
      expect(gone).toEqual([0, 1, 2, 3]);
    });

    describe("on a connection", () => {
      let client: typeof import("./client");
      let n = 0;
      /** A new visit: nothing known but what the browser kept. */
      const visit = async () => {
        vi.resetModules();
        client = await import("./client");
      };
      /**
       * Shows a loop whose first volume takes `one` ms, and the others `rest` ms from when they're asked for. Gives how
       * long those waited.
       */
      const waited = async (one: number, rest: number, { size = 6, loop = `line${n++}`, angle = 0.5 } = {}) => {
        const urls = Array.from({ length: size }, (_, i) => `slow-${loop}-${i}`);
        for (const u of urls) slow.delete(u);
        const release = client.holdDecodes(urls.map((u) => l2(u, angle)));
        const due = new Map<string, number>();
        let after = -1;
        for (let t = 0; due.size < size || Math.max(...due.values()) >= t; t += 50) {
          for (const u of urls) if (due.get(u) === t) slow.get(u)!();
          await vi.advanceTimersByTimeAsync(0);
          for (const u of urls) {
            if (due.has(u) || !slow.has(u)) continue;
            due.set(u, t + (u === urls.at(-1) ? one : rest));
            if (u !== urls.at(-1) && after < 0) after = t;
          }
          await vi.advanceTimersByTimeAsync(50);
        }
        release();
        return after;
      };
      let kept: Map<string, string>;
      beforeEach(async () => {
        vi.useFakeTimers();
        kept = new Map();
        vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
        await visit();
      });
      afterEach(() => {
        vi.useRealTimers();
        vi.stubGlobal("localStorage", undefined);
      });

      it("gives the newest only a short head start where the others come together hardly slower than it, however far away they are", async () => {
        expect(await waited(800, 1_000)).toBe(800);
        expect(await waited(900, 1_000)).toBe(150);
        expect(await waited(900, 1_000, { size: 4 })).toBe(150);
      });

      it("expects a shorter loop to be quicker", async () => {
        // Three beside each other in 1.6 times the time of one: that's full. Five in that time: there's room.
        await waited(500, 800, { size: 4 });
        expect(await waited(500, 800)).toBe(500);
        expect(await waited(500, 800)).toBe(150);
      });

      it("lets the newest have a full one to itself, however soon it comes", async () => {
        expect(await waited(500, 2_000)).toBe(500);
        expect(await waited(500, 2_000)).toBe(500);
        expect(await waited(6_000, 6_000)).toBe(4_000);
        expect(await waited(500, 2_000)).toBe(500);
      });

      it("notices when it gets slow, and when there's room again", async () => {
        await waited(500, 500);
        expect(await waited(1_200, 1_200)).toBe(150);
        expect(await waited(1_300, 1_300)).toBe(150);
        expect(await waited(1_000, 4_000)).toBe(1_000);
        expect(await waited(500, 600)).toBe(500);
        expect(await waited(500, 600)).toBe(150);
      });

      it("learns nothing from volumes that are open already, from a loop of three, or beside another download", async () => {
        await waited(500, 2_000, { loop: "open" });
        expect(await waited(100, 100, { loop: "open", angle: 0.9 })).toBe(100);
        expect(await waited(500, 500, { size: 3 })).toBe(500);
        void client.requestDecode(l2("slow-elsewhere"));
        expect(await waited(500, 500)).toBe(500);
        slow.get("slow-elsewhere")!();
        expect(await waited(500, 500)).toBe(500);
        expect(await waited(500, 500)).toBe(150);
      });

      it("remembers it for the next visit, as long as it's true", async () => {
        await waited(500, 500);
        await visit();
        expect(await waited(500, 500)).toBe(150);
        await waited(3_000, 3_000);
        await visit();
        expect(await waited(500, 2_000)).toBe(500);
        expect(kept.size).toBe(0);
      });

      it("does without where the browser keeps nothing", async () => {
        const no = () => {
          throw new Error("denied");
        };
        vi.stubGlobal("localStorage", { getItem: no, setItem: no, removeItem: no });
        expect(await waited(500, 500)).toBe(500);
        expect(await waited(500, 500)).toBe(150);
      });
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

describe("max value trails", () => {
  it("hands copies to the worker without copying them again, and makes a set of frames once", async () => {
    const got: { sweeps: Sweep[]; moved: Transferable[] }[] = [];
    class TrailWorker {
      onmessage: ((e: MessageEvent) => void) | null = null;
      postMessage(req: Extract<DecodeRequest, { kind: "trail" }>, moved: Transferable[]) {
        got.push({ sweeps: req.sweeps, moved });
        queueMicrotask(() => this.onmessage?.({ data: { id: req.id, ok: true, sweeps: req.sweeps, colors: req.sweeps.map(() => new Uint8Array(4)) } } as MessageEvent));
      }
      terminate() {}
    }
    vi.resetModules();
    vi.stubGlobal("Worker", TrailWorker);
    const { hasTrail, maxTrailSweeps } = await import("./client");
    const sweeps = [sweep, { ...sweep, time: 1 }, { ...sweep, time: 2 }] as Sweep[];
    const scale = { stops: [], unit: "", decimals: 0 };
    const both = Promise.all([maxTrailSweeps("one", sweeps, false, scale), maxTrailSweeps("one", sweeps, false, scale)]);
    // One that's still being made isn't there yet.
    expect(hasTrail("one")).toBe(false);
    const [a, b] = await both;
    expect(a).toBe(b);
    expect(hasTrail("one")).toBe(true);
    expect(got).toHaveLength(1);
    expect(got[0]!.sweeps.map((s) => s.time)).toEqual([sweep!.time, 1, 2]);
    expect(got[0]!.moved).toEqual(got[0]!.sweeps.map((s) => s.data.buffer));
    for (const s of got[0]!.sweeps) {
      // The page goes on drawing its own.
      expect(s.data.buffer).not.toBe(sweep!.data.buffer);
      expect(s.data.every((l, i) => l === sweep!.data[i])).toBe(true);
    }
    // Where there's no room for the copies, the plain loop stays.
    const none = { ...sweep, data: { slice: () => { throw new RangeError("Array buffer allocation failed"); } } } as unknown as Sweep;
    expect(await maxTrailSweeps("two", [none], false, scale)).toBeNull();
    expect(hasTrail("two")).toBe(false);
    vi.unstubAllGlobals();
  });
});
