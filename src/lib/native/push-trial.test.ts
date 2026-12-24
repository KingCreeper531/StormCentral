import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as trial from "./push-trial";
import { ASLEEP, IN_USE, kindsOf, LOWERED, MOBILE, SHOWN, TEST, trialRows, trialText, type TrialEntry } from "./push-trial";

const T0 = Date.UTC(2026, 11, 24, 6);
const many = (n: number, took: number, what: number): TrialEntry[] => Array.from({ length: n }, (_, i) => [T0 + i * 60_000, took, what]);
const row = (log: TrialEntry[], label: string) => trialRows(log).find((r) => r.label === label)!;

describe("the trial of fast warnings", () => {
  it("uses the numbers the phone writes", () => {
    const java = readFileSync(path.resolve(import.meta.dirname, "../../../android/app/src/main/java/io/github/kingcreeper531/stormcentral/PushTrial.java"), "utf8");
    const numbers = Object.fromEntries([...java.matchAll(/private static final int (\w+) = (\d+);/g)].map((m) => [m[1]!, Number(m[2])]));
    for (const name of ["IN_USE", "ASLEEP", "SAVER", "MOBILE", "RESTARTED", "LOWERED", "SHOWN", "TEST"] as const) expect(numbers[name], name).toBe(trial[name]);
  });

  it("passes a state only with enough messages, nearly all on time", () => {
    expect(row(many(19, 1000, ASLEEP), "Deep sleep").verdict).toBe("open");
    expect(row(many(20, 1000, ASLEEP), "Deep sleep").verdict).toBe("good");
    expect(row([...many(19, 1000, ASLEEP), ...many(1, 90_000, ASLEEP)], "Deep sleep")).toMatchObject({ count: 20, onTime: 19, slowest: 90_000, verdict: "good" });
    expect(row([...many(18, 1000, ASLEEP), ...many(2, 90_000, ASLEEP)], "Deep sleep").verdict).toBe("bad");
    expect(row([], "Deep sleep")).toMatchObject({ count: 0, slowest: null, verdict: "open" });
  });

  it("one lowered message is enough to fail", () => {
    expect(row([...many(30, 1000, 0), ...many(1, 1000, LOWERED)], "Screen off")).toMatchObject({ lowered: 1, verdict: "bad" });
  });

  it("counts a message in every state it belongs to, and the screen's three only once", () => {
    const log: TrialEntry[] = [[T0, 1, ASLEEP | MOBILE], [T0, 1, IN_USE], [T0, 1, 0], [T0, 1, IN_USE | ASLEEP]];
    expect(trialRows(log).map((r) => [r.label, r.count])).toEqual([["Screen on", 2], ["Screen off", 1], ["Deep sleep", 1], ["Battery saver", 0], ["Mobile data", 1], ["Restarted, app not opened", 0], ["All messages", 4]]);
  });

  it("tells warnings that showed something from those that didn't, without the tests", () => {
    expect(kindsOf([[T0, 1, SHOWN], [T0, 1, 0], [T0, 1, TEST | SHOWN]])).toEqual({ tests: 1, warnings: 2, shown: 1 });
  });

  it("writes it all down as text", () => {
    expect(trialText({ missed: 1, tests: 3, pause: 5_400_000, log: [[T0, 1234, ASLEEP | SHOWN]] }, 2).split("\n")).toEqual([
      "warnings 1, shown 1, missed 1, tests 0 of 3, unreadable 2, longest pause between regular checks 90 min",
      "",
      "state\tmessages\twithin 30 s\tslowest s\tlowered\tverdict",
      "Screen on\t0\t0\t\t0\topen",
      "Screen off\t0\t0\t\t0\topen",
      "Deep sleep\t1\t1\t1\t0\topen",
      "Battery saver\t0\t0\t\t0\topen",
      "Mobile data\t0\t0\t\t0\topen",
      "Restarted, app not opened\t0\t0\t\t0\topen",
      "All messages\t1\t1\t1\t0\topen",
      "",
      "time\ttook ms\tphone",
      "2026-12-24T06:00:00\t1234\t66",
    ]);
  });
});
