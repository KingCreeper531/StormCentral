import { describe, expect, it } from "vitest";
import { judgeHistory, type PastPost } from "./history";

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const report = (text: string, minAgo = 0, extra: Partial<PastPost> = {}): PastPost => ({ text, at: NOW - minAgo * MIN, category: "hail", lat: 35.22, lon: -97.44, ...extra });
const comment = (text: string, minAgo = 0): PastPost => ({ text, at: NOW - minAgo * MIN });

describe("reports", () => {
  it("takes a second tap on Post for what it is", () => {
    expect(judgeHistory(report("Quarter size hail"), [report("Quarter size hail", 0.2)], false)).toMatchObject({ action: "refuse", reason: "repeat" });
    expect(judgeHistory(report("Quarter size hail"), [report("Quarter size hail", 0.2, { lat: 35.3 })], false)).toBeNull();
    expect(judgeHistory(report("Still hailing"), [report("Still hailing", 9)], false)).toBeNull();
  });

  it("holds the same text the third time in an hour, however it is dressed up", () => {
    const text = "Buy my storm photos, they are great";
    const past = [report("BUY my storm photos... they are GREAT!!", 40), report("buy my st\u200Borm photos they are great", 20)];
    expect(judgeHistory(report(text), past, false)).toMatchObject({ action: "hold", reason: "repeat" });
    expect(judgeHistory(report(text), [past[0]!, report("Something else", 5)], false)).toBeNull();
    expect(judgeHistory(report(text), [report(text, 61), report(text, 62), report(text, 63)], false)).toBeNull();
  });

  it("lets a chaser say Hail again and again as they drive", () => {
    const past = [10, 20, 30, 40, 50, 55].map((m) => report("Hail", m, { lat: 35 + m / 100 }));
    expect(judgeHistory(report("Hail"), past, false)).toBeNull();
    const parked = [10, 20, 30, 40, 50].map((m) => report("Hail", m));
    expect(judgeHistory(report("Hail"), parked.slice(1), false)).toBeNull();
    expect(judgeHistory(report("Hail"), parked, false)).toMatchObject({ action: "hold" });
  });

  it("lets a tornado be reported in the same words from every place it reaches", () => {
    const at = (lat: number, lon: number, minAgo = 0) => report("Tornado on the ground", minAgo, { category: "tornado", lat, lon });
    const past = [at(35.25, -97.6, 12), at(35.3, -97.52, 6)];
    expect(judgeHistory(at(35.33, -97.49), past, false)).toBeNull();
    // Even from one spot it stays up: the moderators look at it afterwards.
    expect(judgeHistory(at(35.25, -97.6), [at(35.25, -97.6, 12), at(35.255, -97.6, 6)], false)).toMatchObject({ action: "flag", reason: "repeat" });
    // A text that reports nothing in particular doesn't get around it by moving.
    const ad = (lat: number, minAgo: number) => report("Come see my storm prints", minAgo, { category: "observation", lat });
    expect(judgeHistory(ad(35.5, 0), [ad(35.2, 20), ad(35.3, 10)], false)).toMatchObject({ action: "hold", reason: "repeat" });
  });

  it("looks harder at an account made today", () => {
    const burst = [1, 3, 5, 7, 9].map((m) => report(`Report number ${m}`, m));
    expect(judgeHistory(report("One more"), burst, true)).toMatchObject({ action: "hold", reason: "flood" });
    expect(judgeHistory(report("One more"), burst, false)).toBeNull();
    const everywhere = [report("Tornado in Dallas", 30, { lat: 32.78, lon: -96.8 }), report("Tornado in Denver", 15, { lat: 39.74, lon: -104.99 })];
    expect(judgeHistory(report("Tornado in Norman"), everywhere, true)).toBeNull(); // Norman and Dallas are a drive apart
    expect(judgeHistory(report("Tornado in Miami", 0, { lat: 25.76, lon: -80.19 }), everywhere, true)).toMatchObject({ action: "hold", reason: "flood" });
    expect(judgeHistory(report("Tornado in Miami", 0, { lat: 25.76, lon: -80.19 }), everywhere, false)).toBeNull();
  });
});

describe("comments", () => {
  it("are refused the third time, short ones the sixth", () => {
    const text = "Check your facts before you post this";
    expect(judgeHistory(comment(text), [comment(text, 5)], false)).toBeNull();
    expect(judgeHistory(comment(text), [comment(text, 5), comment(text, 9)], false)).toMatchObject({ action: "refuse", reason: "repeat" });
    const safe = (n: number) => Array.from({ length: n }, (_, i) => comment("Stay safe!", i + 1));
    expect(judgeHistory(comment("Stay safe!"), safe(4), false)).toBeNull();
    expect(judgeHistory(comment("Stay safe!"), safe(5), false)).toMatchObject({ reason: "repeat" });
  });

  it("are stopped at the seventh in a minute", () => {
    const quick = (n: number) => Array.from({ length: n }, (_, i) => comment(`reply ${"abcdefgh"[i]}`, i / 10));
    expect(judgeHistory(comment("last one"), quick(5), false)).toBeNull();
    expect(judgeHistory(comment("last one"), quick(6), false)).toMatchObject({ action: "refuse", reason: "flood" });
  });

  it("made of nothing but emoji don't count as the same text", () => {
    expect(judgeHistory(comment("🌪️"), Array.from({ length: 6 }, (_, i) => comment("👍", i + 1)), false)).toBeNull();
  });
});
