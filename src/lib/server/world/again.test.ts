import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
type Asked = { source: string; now: number; again?: true; kept?: true };
const asked: (Asked & { at: number; answer: (a: unknown) => void })[] = [];
vi.mock("./helper", () => ({ keptHelper: () => ({ ask: (q: Asked) => new Promise((answer) => asked.push({ ...q, at: Date.now(), answer })), stop() {} }) }));
import { sourceOf } from "../../world/sources";
import { gather, newMemory, type Ask } from "./gather";

const NOW = Date.parse("2026-12-29T23:30:00Z");
const fixture = (name: string) => readFileSync(path.join(import.meta.dirname, "../../world/fixtures", `${name}.xml`));

describe("the files of a list that didn't come", () => {
  const is = sourceOf("is")!;
  const LIST = "https://api.vedur.is/cap/v1/capbroker/active/feed/met";
  const url = (n: string) => `https://api.vedur.is/${n}`;
  function service(names: string[], web: Record<string, Buffer>) {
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
      if (!file) throw new Error("timeout");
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
  async function times(is: ("gap" | "whole" | "fails")[], forMs: number) {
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
        q.answer(how === "fails" ? { source: "is", failed: "timeout" } : list("is", how === "gap"));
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
  it("one that fails with a gap in what we have is never left alone for longer than a round; without one the pause grows as before", async () => {
    const longest = (got: Awaited<ReturnType<typeof times>>) => Math.max(...got.slice(1).map(([at], i) => at - got[i]![0]));
    expect(longest(await times(["gap", "fails"], 60 * 60_000))).toBeLessThanOrEqual(306);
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
  it("(without a gap)", async () => {
    const got = await times(["whole", "fails"], 100 * 60_000);
    expect(Math.max(...got.slice(1).map(([at], i) => at - got[i]![0]))).toBeGreaterThan(1_000);
  });
});
