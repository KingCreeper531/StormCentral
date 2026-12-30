import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
type Asked = { source: string; now: number; again?: true; kept?: true };
const asked: (Asked & { at: number; answer: (a: unknown) => void })[] = [];
vi.mock("./helper", () => ({ keptHelper: () => ({ ask: (q: Asked) => new Promise((answer) => asked.push({ ...q, at: Date.now(), answer })), stop() {} }) }));
const fetched = vi.fn<(url: string, how: object) => Promise<Response>>();
vi.mock("../fetch-straight", () => ({ fetchStraight: (url: string, how: object) => fetched(url, how) }));
import { sourceOf } from "../../world/sources";
import { ask, gather, newMemory, Refused, ROUND_MS, type Ask } from "./gather";

const NOW = Date.parse("2026-12-29T23:30:00Z");
const fixture = (name: string) => readFileSync(path.join(import.meta.dirname, "../../world/fixtures", `${name}.xml`));

describe("the files of a list that didn't come", () => {
  const is = sourceOf("is")!;
  const LIST = "https://api.vedur.is/cap/v1/capbroker/active/feed/met";
  const url = (n: string) => `https://api.vedur.is/${n}`;
  function service(names: string[], web: Record<string, Buffer | Error>) {
    const calls: string[] = [];
    let [busy, most, slowMs] = [0, 0, 0];
    const how: Ask = async (u) => {
      calls.push(u === LIST ? "LIST" : u.split("/").at(-1)!);
      most = Math.max(most, ++busy);
      await Promise.resolve();
      if (slowMs) vi.setSystemTime(Date.now() + slowMs);
      busy--;
      if (u === LIST) return { body: Buffer.from(`<rss><channel>${names.map((n) => `<item><link>${url(n)}</link></item>`).join("")}</channel></rss>`), tag: null };
      const file = web[u.split("/").at(-1)!];
      if (!file || file instanceof Error) throw file ?? new Error("timeout");
      return { body: file, tag: null };
    };
    return { how, web, taken: () => calls.splice(0), most: () => { const m = most; most = 0; return m; }, slow: (ms: number) => void (slowMs = ms) };
  }
  beforeEach(() => void vi.useFakeTimers({ now: NOW, toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());

  it("are asked for alone, one after the other, without the list, and what we have stays as old as that is", async () => {
    const s = service(["west", "a", "b", "east"], { west: fixture("is-snowstorm-allclear") });
    const memory = newMemory();
    const first = await gather(is, memory, NOW, s.how);
    expect(first).toMatchObject({ missing: true, read: { readAt: NOW, unread: 3 } });
    s.taken();
    s.most();
    s.web.east = fixture("is-snowstorm-update-allclear");
    const again = await gather(is, memory, NOW + 20_000, s.how, true);
    expect(s.taken().sort()).toEqual(["a", "b", "east"]);
    expect(s.most()).toBe(1);
    expect(again).toMatchObject({ missing: true, read: { readAt: NOW, unread: 2 } });
    expect(again.out).toHaveLength(2);
    // The next round asks for the list, and for what's still missing.
    expect((await gather(is, memory, NOW + 300_000, s.how)).read.readAt).toBe(NOW + 300_000);
    expect(s.taken()).toEqual(["LIST", "a", "b"]);
  });

  it("where one keeps us waiting it's the only one, and the next time it's another's turn", async () => {
    const s = service(["a", "b", "c"], {});
    const memory = newMemory();
    await gather(is, memory, NOW, s.how);
    s.taken();
    s.slow(20_000);
    const turns: string[] = [];
    for (let i = 0; i < 3; i++) {
      await gather(is, memory, Date.now(), s.how, true);
      const now = s.taken();
      expect(now).toHaveLength(1);
      turns.push(...now);
    }
    expect(turns.sort()).toEqual(["a", "b", "c"]);
  });

  it("never wait longer because they didn't come so often: with every round, as long as they're named", async () => {
    const s = service(["a", "b"], {});
    const memory = newMemory();
    for (let i = 0; i < 20; i++) {
      await gather(is, memory, Date.now(), s.how);
      expect(s.taken().sort(), `round ${i}`).toEqual(["LIST", "a", "b"]);
      vi.setSystemTime(Date.now() + 300_000);
    }
    // And there it is at last.
    s.web.b = fixture("is-snowstorm-allclear");
    expect(await gather(is, memory, NOW, s.how)).toMatchObject({ missing: true, read: { unread: 1 }, out: [{}] });
  });

  it("only one in whose place something unusable comes is left alone after eight times, for half an hour, and isn't worth a look of its own", async () => {
    const s = service(["west", "page"], { west: fixture("is-snowstorm-allclear"), page: Buffer.from("<!DOCTYPE html><html></html>") });
    const memory = newMemory();
    const look = async () => {
      const got = await gather(is, memory, Date.now(), s.how);
      return [s.taken().includes("page"), !!got.missing, got.read.unread];
    };
    for (let i = 0; i < 7; i++) expect(await look()).toEqual([true, true, 1]);
    expect(await look()).toEqual([true, false, 1]);
    vi.setSystemTime(Date.now() + 29 * 60_000);
    expect(await look()).toEqual([false, false, 1]);
    vi.setSystemTime(Date.now() + 60_000);
    s.web.page = fixture("is-snowstorm-update-allclear");
    expect(await look()).toEqual([true, false, 0]);
  });

  it("in a round never more than three at once, and those that failed before don't hold up the next source for long", async () => {
    const s = service(Array.from({ length: 12 }, (_, i) => `f${i}`), {});
    const memory = newMemory();
    await gather(is, memory, NOW, s.how);
    expect(s.taken()).toHaveLength(13);
    expect(s.most()).toBe(3);
    s.slow(20_000);
    const began = Date.now();
    await gather(is, memory, began, s.how);
    // The list, and one time three.
    expect(s.taken().length).toBeLessThanOrEqual(4);
  });

  it("those that come are asked for one after the other to the end, however many had failed; after one that kept us waiting only two turns", async () => {
    const names = Array.from({ length: 24 }, (_, i) => `f${i}`);
    const s = service(names, {});
    const memory = newMemory();
    await gather(is, memory, NOW, s.how);
    for (const n of names) s.web[n] = Buffer.from(fixture("is-snowstorm-allclear").toString().replace(/<identifier>[^<]*/, `<identifier>${n}`));
    s.taken();
    // Three at once: each step of this clock is a third of the six seconds one takes.
    s.slow(2_000);
    expect((await gather(is, memory, Date.now(), s.how)).read.unread).toBe(0);
  });

  it("one that its server doesn't have is asked for with the rounds, and isn't worth a look", async () => {
    const s = service(["west", "gone"], { west: fixture("is-snowstorm-allclear"), gone: new Refused(404, "x") });
    const memory = newMemory();
    const got = await gather(is, memory, NOW, s.how);
    expect([got.missing, got.read.unread]).toEqual([undefined, 1]);
    // Beside another that didn't come a look asks for that one alone.
    const t = service(["gone", "late"], { gone: new Refused(410, "x") });
    const other = newMemory();
    expect((await gather(is, other, NOW, t.how)).missing).toBe(true);
    t.taken();
    await gather(is, other, NOW, t.how, true);
    expect(t.taken()).toEqual(["late"]);
    await gather(is, other, NOW, t.how);
    expect(t.taken().sort()).toEqual(["LIST", "gone", "late"]);
  });

  it("too many requests for one file: the others are asked for all the same, that one not between two rounds, nor before its time", async () => {
    const s = service(["busy", "west", "slow"], { busy: new Refused(429, "x", 400_000), west: fixture("is-snowstorm-allclear") });
    const memory = newMemory();
    const got = await gather(is, memory, NOW, s.how);
    expect([got.waitMs, got.missing, got.read.unread]).toEqual([undefined, true, 2]);
    s.taken();
    await gather(is, memory, NOW, s.how, true);
    expect(s.taken()).toEqual(["slow"]);
    for (const [at, files] of [[300_000, ["LIST", "slow"]], [600_000, ["LIST", "busy", "slow"]]] as const) {
      vi.setSystemTime(NOW + at);
      await gather(is, memory, Date.now(), s.how);
      expect(s.taken().sort(), String(at)).toEqual(files);
    }
    // The only one that's missing isn't worth a look.
    s.web.slow = fixture("is-snowstorm-update-allclear");
    vi.setSystemTime(NOW + 1_200_000);
    expect((await gather(is, memory, Date.now(), s.how)).missing).toBeUndefined();
  });

  it("two in a row end the round for all files, for as long as their server says; the list is asked with each round all the same", async () => {
    for (const waitMs of [900_000, 0]) {
      vi.setSystemTime(NOW);
      const names = Array.from({ length: 9 }, (_, i) => `f${i}`);
      const s = service(names, Object.fromEntries(names.map((n) => [n, new Refused(429, "x", waitMs)])));
      const memory = newMemory();
      const got = await gather(is, memory, NOW, s.how);
      expect([got.waitMs, got.missing, got.read.unread]).toEqual([undefined, undefined, 9]);
      expect(s.taken().length).toBeLessThanOrEqual(5);
      await gather(is, memory, NOW, s.how, true);
      expect(s.taken()).toEqual([]);
      vi.setSystemTime(NOW + 300_000);
      await gather(is, memory, Date.now(), s.how);
      expect(s.taken().length, String(waitMs)).toBe(waitMs ? 1 : 4);
      for (const n of names) s.web[n] = Buffer.from(fixture("is-snowstorm-allclear").toString().replace(/<identifier>[^<]*/, `<identifier>${n}`));
      vi.setSystemTime(NOW + 1_300_000);
      expect((await gather(is, memory, Date.now(), s.how)).read.unread).toBe(0);
    }
  });

  it("with another answer between them they aren't in a row; for the list itself nothing follows at all", async () => {
    const names = ["a", "west", "b", "c"];
    let last = Promise.resolve();
    const s = service(names, { a: new Refused(429, "x", 0), west: fixture("is-snowstorm-allclear"), b: new Refused(429, "x", 0), c: fixture("is-snowstorm-update-allclear") });
    // One after the other, as they're asked for.
    const how: Ask = (...q) => {
      const mine = last.then(() => s.how(...q));
      last = mine.then(() => {}, () => {});
      return mine;
    };
    expect((await gather(is, newMemory(), NOW, how)).out).toHaveLength(2);
    await expect(gather(is, newMemory(), NOW, async () => Promise.reject(new Refused(429, "x", 5_000)))).rejects.toMatchObject({ waitMs: 5_000 });
  });

  it("at a storm's start: a file that answers with something unusable for minutes is there with the next round, however many looks there were", async () => {
    const names = Array.from({ length: 12 }, (_, i) => `f${i}`);
    const page = Buffer.from("<html></html>");
    const s = service(names, Object.fromEntries(names.map((n) => [n, page])));
    const memory = newMemory();
    await gather(is, memory, NOW, s.how);
    const real = (n: string) => Buffer.from(fixture("is-snowstorm-allclear").toString().replace(/<identifier>[^<]*/, `<identifier>${n}`));
    for (let i = 0; i < 11; i++) {
      s.web[names[i]!] = real(names[i]!);
      vi.setSystemTime(NOW + (i + 1) * 20_000);
      expect(await gather(is, memory, Date.now(), s.how, true)).toMatchObject({ came: true, missing: true });
    }
    s.web.f11 = real("f11");
    vi.setSystemTime(NOW + 300_000);
    expect((await gather(is, memory, Date.now(), s.how)).read.unread).toBe(0);
  });

  it("no more than twenty in a look, each in its turn; and it says when another one is missing than the last time", async () => {
    const names = Array.from({ length: 50 }, (_, i) => `f${i}`);
    const s = service(names, {});
    const memory = newMemory();
    expect((await gather(is, memory, NOW, s.how)).anew).toBe(true);
    s.taken();
    const asked: string[] = [];
    for (let i = 1; i <= 3; i++) {
      vi.setSystemTime(NOW + i * 20_000);
      expect((await gather(is, memory, Date.now(), s.how, true)).anew).toBeUndefined();
      const now = s.taken();
      expect(now).toHaveLength(20);
      asked.push(...now);
    }
    expect(new Set(asked).size).toBe(50);
    names.push("new");
    expect((await gather(is, memory, Date.now(), s.how)).anew).toBe(true);
    expect((await gather(is, memory, Date.now(), s.how)).anew).toBeUndefined();
  });

  it("reads how long from the answer: seconds, a date, nothing, or far too long", async () => {
    for (const [after, ms] of [["120", 120_000], [new Date(NOW + 90_000).toUTCString(), 90_000], [null, 0], ["soon", 0], ["99999999", 600_000]] as const) {
      fetched.mockResolvedValueOnce(new Response("", { status: 429, headers: after ? { "retry-after": after } : {} }));
      await expect(ask("https://api.vedur.is/x", 100, null), String(after)).rejects.toMatchObject({ status: 429, waitMs: ms });
    }
    fetched.mockResolvedValueOnce(new Response("", { status: 503, headers: { "retry-after": "120" } }));
    await expect(ask("https://api.vedur.is/x", 100, null)).rejects.toMatchObject({ status: 503, waitMs: undefined });
  });

  it("whatever hangs, a round is over in time, with what was read by then", async () => {
    vi.useFakeTimers({ now: NOW, toFake: ["setTimeout", "clearTimeout", "Date"] });
    const s = service(["west", "a", "b", "c"], { west: fixture("is-snowstorm-allclear") });
    const got = gather(is, newMemory(), NOW, (url, most, since) => (/\/[abc]$/.test(url) ? new Promise(() => {}) : s.how(url, most, since)));
    let done = false;
    void got.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(ROUND_MS - 100);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(await got).toMatchObject({ missing: true, read: { unread: 3 }, out: [{}] });
    expect(ROUND_MS).toBeLessThan(90_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("without a list that was read it's an ordinary round", async () => {
    const s = service(["west"], { west: fixture("is-snowstorm-allclear") });
    expect((await gather(is, newMemory(), NOW, s.how, true)).out).toHaveLength(1);
    expect(s.taken()).toEqual(["LIST", "west"]);
  });

  it("Japan's too: only the offices that wait, and none twice before the others", async () => {
    const jp = sourceOf("jp")!;
    const feed = jp.feed as Extract<typeof jp.feed, { kind: "jma" }>;
    const names = ["20261228210314_0_VPWW61_180000", "20261228200000_0_VPWW57_014100"];
    const calls: string[] = [];
    let slow = false;
    const how: Ask = async (u) => {
      calls.push(u);
      if (slow) vi.setSystemTime(Date.now() + 20_000);
      if (u !== feed.url && u !== feed.week) throw new Error("timeout");
      return { body: Buffer.from(`<feed xmlns="x">${names.map((n) => `<entry><id>${feed.files}${n}.xml</id></entry>`).join("")}</feed>`), tag: null };
    };
    const memory = newMemory();
    expect(await gather(jp, memory, NOW, how)).toMatchObject({ missing: true });
    calls.length = 0;
    slow = true;
    for (let i = 0; i < 2; i++) expect(await gather(jp, memory, Date.now(), how, true)).toMatchObject({ missing: true, read: { readAt: NOW } });
    expect(calls.map((u) => u.slice(feed.files.length, -4)).sort()).toEqual([...names].sort());
  });

  it("Japan's refusals: one office waits alone, two in a row end the round, and its lists are asked all the same", async () => {
    const jp = sourceOf("jp")!;
    const feed = jp.feed as Extract<typeof jp.feed, { kind: "jma" }>;
    const names = Array.from({ length: 8 }, (_, i) => `20261228210314_0_VPWW61_18000${i}`);
    let busy = new Set([names[0]!]);
    const files: string[] = [];
    const how: Ask = async (u) => {
      if (u === feed.url || u === feed.week) return { body: Buffer.from(`<feed xmlns="x">${names.map((n) => `<entry><id>${feed.files}${n}.xml</id></entry>`).join("")}</feed>`), tag: null };
      const name = u.slice(feed.files.length, -4);
      files.push(name);
      if (busy.has(name)) throw new Refused(429, "x", 400_000);
      return { body: fixture("jp-thunder-snow"), tag: null };
    };
    const memory = newMemory();
    const first = await gather(jp, memory, NOW, how);
    expect([first.read.unread, first.missing, first.waitMs]).toEqual([1, undefined, undefined]);
    files.length = 0;
    await gather(jp, memory, NOW, how, true);
    vi.setSystemTime(NOW + 180_000);
    await gather(jp, memory, Date.now(), how);
    expect(files).toEqual([]);
    vi.setSystemTime(NOW + 540_000);
    busy = new Set();
    expect((await gather(jp, memory, Date.now(), how)).read.unread).toBe(0);
    expect(files).toEqual([names[0]]);
    // All of them, after a start.
    busy = new Set(names);
    files.length = 0;
    const other = newMemory();
    expect((await gather(jp, other, Date.now(), how)).missing).toBeUndefined();
    expect(files.length).toBeLessThanOrEqual(5);
  });
});

describe("when a source is asked again", () => {
  beforeEach(() => {
    vi.resetModules();
    delete (globalThis as { __stormcentralWorld?: unknown }).__stormcentralWorld;
    vi.stubEnv("KEEP_DIR", "");
    asked.length = 0;
    vi.useFakeTimers({ now: NOW, toFake: ["setTimeout", "clearTimeout", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });
  const list = (source: string, missing: boolean) => ({ source, read: { readAt: Date.now(), madeAt: null, unread: missing ? 2 : 0, undrawn: 0, newestAt: Date.now() }, warnings: [], box: null, pack: new Uint8Array(1), exact: {}, boxes: {}, words: {}, ...(missing && { missing: true }) });
  /** Every other source is whole. `is`: Iceland's answers, one after the other, the last one for good. When it was asked, in seconds from the first time. */
  async function times(is: string[], forMs: number) {
    const { want } = await import("./keep");
    const got: string[] = [];
    let first = 0;
    let done = 0;
    for (const end = Date.now() + forMs; Date.now() < end; await vi.advanceTimersByTimeAsync(500)) {
      want();
      for (; done < asked.length; done++) {
        const q = asked[done]!;
        if (q.source !== "is") {
          q.answer(list(q.source, false));
          continue;
        }
        const how = is[Math.min(got.length, is.length - 1)]!;
        first ||= q.at;
        got.push(`${Math.round((q.at - first) / 1000)}${q.again ? "" : " list"}`);
        const waitMs = Number(/wait (\d+)/.exec(how)?.[1]) * 1000 || undefined;
        q.answer(how === "fails" || how.startsWith("list wait") ? { source: "is", failed: "timeout", waitMs } : { ...list("is", how !== "whole"), waitMs, ...(how === "came" && { came: true }), ...(how === "another" && { anew: true }), ...(how === "nothing" && { empty: true, missing: undefined }) });
      }
    }
    return got.map((g) => g.split(" ")).map(([at, l]) => [Number(at), l ?? "files"] as const);
  }
  const near = (got: readonly (readonly [number, string])[], want: readonly (readonly [number, string])[]) => {
    expect(got.slice(0, want.length).map(([, what]) => what)).toEqual(want.map(([, what]) => what));
    want.forEach(([at], i) => expect(Math.abs(got[i]![0] - at), `${i}: ${got[i]![0]} s, not ${at}`).toBeLessThanOrEqual(6));
  };

  it("with a gap after 20 s, 60 s and 2 min for the files alone, then with every round, never later", async () => {
    near(await times(["gap"], 20 * 60_000), [[0, "list"], [20, "files"], [80, "files"], [200, "files"], [300, "list"], [600, "list"], [900, "list"]]);
  });
  it("as soon as nothing is missing at its usual times, and the next gap begins anew", async () => {
    near(await times(["gap", "whole", "gap", "whole"], 12 * 60_000), [[0, "list"], [20, "files"], [300, "list"], [320, "files"], [600, "list"]]);
  });
  for (const first of ["gap", "whole", "fails"] as const)
    it(`one that fails for hours (${first} before) is never left alone for longer than a round`, async () => {
      const got = await times([first, "fails"], 3 * 3_600_000);
      expect(got.length).toBeGreaterThan(30);
      expect(Math.max(...got.slice(1).map(([at], i) => at - got[i]![0]))).toBeLessThanOrEqual(306);
    });
  it("as long as files come, looks follow one another", async () => {
    near(await times(["gap", "came", "came", "gap"], 6 * 60_000), [[0, "list"], [20, "files"], [40, "files"], [60, "files"], [120, "files"], [240, "files"], [300, "list"]]);
  });
  it("another one that's missing has looks of its own, whatever an old one has used up; the same one coming and going makes no more than three a round", async () => {
    near(await times(["gap", "gap", "gap", "gap", "another", "gap"], 11 * 60_000), [[0, "list"], [20, "files"], [80, "files"], [200, "files"], [300, "list"], [320, "files"], [380, "files"], [500, "files"], [600, "list"]]);
  });
  it("(a whole hour of it)", async () => {
    // With each list another one is missing, and with none it comes in between.
    const got = await times(Array.from({ length: 400 }, () => "another"), 3_600_000);
    expect(got.filter(([, what]) => what === "list").length).toBeGreaterThanOrEqual(11);
    expect(got.length).toBeLessThanOrEqual(3_600 / 20 + 12);
  });
  it("an empty list all of a sudden is asked for again after 20 s and one minute more, then with its rounds", async () => {
    near(await times(["whole", "nothing", "nothing", "nothing", "nothing", "whole", "nothing", "whole"], 40 * 60_000), [[0, "list"], [300, "list"], [320, "list"], [380, "list"], [680, "list"], [980, "list"], [1_280, "list"], [1_300, "list"], [1_600, "list"]]);
  });
  it("too many requests: nothing for as long as its server says, and never sooner than its usual time", async () => {
    near(await times(["wait 900", "wait 10", "list wait 700", "whole"], 40 * 60_000), [[0, "list"], [900, "list"], [1_200, "list"], [1_900, "list"]]);
  });
  it("two slow services at once: Japan's and Germany's rounds go on, and the files that are missing come in between", async () => {
    const { want } = await import("./keep");
    /** A list that takes its twenty seconds and files that never come; a look at the files alone. */
    const took = (q: Asked) => (q.source === "is" || q.source === "no" ? (q.again ? 25_000 : 45_000) : 1_500);
    const begun: Record<string, number[]> = {};
    let looks = 0;
    let done = 0;
    for (const end = Date.now() + 2 * 3_600_000; Date.now() < end; await vi.advanceTimersByTimeAsync(500)) {
      want();
      for (; done < asked.length; done++) {
        const q = asked[done]!;
        if (q.again) {
          looks++;
          // Nobody else's round is due before it's over.
          for (const [id, at] of Object.entries(begun)) expect(at.at(-1)! + took({ source: id, now: 0 }) + sourceOf(id)!.everyMs, `${id} during a look`).toBeGreaterThan(q.at + 25_000 - 1_000);
        }
        else (begun[q.source] ??= []).push(q.at);
        setTimeout(() => q.answer(list(q.source, q.source === "is" || q.source === "no")), took(q));
      }
    }
    const longest = (id: string) => Math.max(...begun[id]!.slice(1).map((t, i) => t - begun[id]![i]!)) / 1000;
    // Three minutes, and what the two take: never both rounds and a look on top.
    expect(longest("jp")).toBeLessThanOrEqual(180 + 2 * 45 + 25);
    expect(longest("de")).toBeLessThanOrEqual(180 + 2 * 45 + 25);
    expect(looks).toBe(6);
  });
});
