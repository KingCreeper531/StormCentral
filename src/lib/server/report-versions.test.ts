import { describe, expect, it, vi } from "vitest";
import { parseLsrGeoJson } from "../feeds/storm-parse";
import type { StormReport, StormReportsResponse } from "../feeds/storm-reports";
import { newestFirst, newestReports, withChanges, type ReportChanges } from "../report-changes";
import { ReportVersions } from "./report-versions";

const at = (min: number) => new Date(Date.UTC(2026, 4, 1, 0, min)).toISOString();
const report = (id: string, min: number, more: Partial<StormReport> = {}): StormReport => ({
  id, time: at(min), kind: "hail", typeText: "HAIL", magnitude: 1, unit: "INCH", measured: true, place: "Norman", county: null, state: "OK", source: null, remark: null, wfo: "OUN", lat: 35, lon: -97, ...more,
});
const list = (reports: StormReport[], updated = at(0)): StormReportsResponse => ({ reports: [...reports].sort(newestFirst), hours: 6, updated });
const isChanges = (a: object): a is ReportChanges => "since" in a;
/** Over the line and back. */
const sent = <T>(x: T) => JSON.parse(JSON.stringify(x)) as T;

describe("ReportVersions", () => {
  const many = Array.from({ length: 40 }, (_, i) => report(`r${i}`, i));

  it("says only what's new, changed or gone, and the page has the same list again", () => {
    const v = new ReportVersions();
    const before = sent(v.since(list(many), null)) as StormReportsResponse;
    const next = list([...many.slice(2).map((r) => (r.id === "r5" ? { ...r, magnitude: 2 } : r)), report("late", 7), report("new", 50)], at(2));
    const answer = sent(v.since(next, before.version!));
    expect(isChanges(answer) && [answer.changed.map((r) => r.id).sort(), answer.gone.sort()]).toEqual([["late", "new", "r5"], ["r0", "r1"]]);
    expect(withChanges(before, answer as ReportChanges)).toEqual({ ...next, version: v.named(next).version });
  });

  it("says that nothing is new, with the time it looked", () => {
    const v = new ReportVersions();
    const before = v.named(list(many));
    const answer = v.since(list(many, at(9)), before.version) as ReportChanges;
    expect(answer).toMatchObject({ version: before.version, updated: at(9), changed: [], gone: [] });
    const after = withChanges(before, answer)!;
    expect(after.updated).toBe(at(9));
    expect(after.reports).toBe(before.reports);
  });

  it("sends the whole list for a version it doesn't know, one of long ago, or when most is new", () => {
    const v = new ReportVersions();
    const first = v.named(list(many)).version;
    expect(isChanges(v.since(list(many), "nobody-knows"))).toBe(false);
    expect(isChanges(v.since(list(many.map((r) => ({ ...r, magnitude: 3 }))), first))).toBe(false);
    for (let i = 0; i < 20; i++) v.named(list([...many, report(`x${i}`, 60)]));
    expect(isChanges(v.since(list(many.slice(1)), first))).toBe(false);
  });

  it("keeps a version that's still the newest, however often it's asked for", () => {
    const v = new ReportVersions();
    const { version } = v.named(list(many));
    for (let i = 0; i < 30; i++) expect(isChanges(v.since(list(many, at(i)), version))).toBe(true);
  });

  it("gives everybody the same answer object, which is written and compressed once", () => {
    const v = new ReportVersions();
    const { version } = v.named(list(many));
    const next = list(many.slice(1));
    expect(v.since(next, version)).toBe(v.since(next, version));
    expect(v.since(next, null)).toBe(v.since(next, null));
  });

  it("a page that follows for hours, asking late now and then, always has the server's list", async () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const v = new ReportVersions();
    let now = many;
    let page: StormReportsResponse | undefined;
    let small = 0;
    for (let i = 0; i < 400; i++) {
      now = now.filter(() => random() > 0.03).map((r) => (random() < 0.03 ? { ...r, remark: `${i}` } : r));
      for (let n = Math.floor(random() * 4); n > 0; n--) now = [...now, report(`n${i}-${n}`, Math.floor(random() * 300))];
      const feed = list(now, at(i));
      v.named(feed);
      if (random() < 0.3) continue;
      const have = page?.version;
      page = await newestReports("/api/storm-reports?hours=6", page, async <T,>(path: string) => {
        const answer = v.since(feed, new URL(path, "https://x").searchParams.get("have"));
        if (isChanges(answer)) small++;
        return sent(answer) as T;
      });
      expect(page, `step ${i}, from ${have}`).toEqual({ ...feed, version: v.named(feed).version });
    }
    expect(small).toBeGreaterThan(200);
  });
});

describe("newestFirst", () => {
  it("is the order the server's list comes in", () => {
    // Several at the same minute, so that their ids decide.
    const features = Array.from({ length: 60 }, (_, i) => ({
      geometry: { type: "Point", coordinates: [-97 + ((i * 7) % 60) / 100, 35 - (i % 9) / 10] },
      properties: { valid: at((i * 13) % 20), type: i % 2 ? "H" : "D", typetext: i % 2 ? "HAIL" : "TSTM WND DMG", city: `Place ${i}`, st: "OK", wfo: "OUN" },
    }));
    const list = parseLsrGeoJson({ type: "FeatureCollection", features });
    expect(list).toHaveLength(60);
    expect([...list].reverse().sort(newestFirst)).toEqual(list);
  });
});

describe("newestReports", () => {
  const before: StormReportsResponse = { ...list([report("a", 1)]), version: "v1" };
  const whole = { ...list([report("a", 1), report("b", 2)]), version: "v2" };

  it("asks for the whole list without one, or with one from a server that doesn't name it", async () => {
    const get = vi.fn(async () => whole);
    await newestReports("/p?hours=6", undefined, get as never);
    await newestReports("/p?hours=6", list([]), get as never);
    expect(get.mock.calls).toEqual([["/p?hours=6"], ["/p?hours=6"]]);
  });

  it("loads the whole list when the changes don't fit the one it has", async () => {
    for (const wrong of [{ since: "v0" }, { count: 9 }]) {
      const changes: ReportChanges = { since: "v1", version: "v2", hours: 6, updated: at(3), changed: [report("b", 2)], gone: [], count: 2, ...wrong };
      const get = vi.fn(async (path: string) => (path.includes("have=") ? changes : whole));
      expect(await newestReports("/p?hours=6", before, get as never)).toBe(whole);
      expect(get.mock.calls.map(([p]) => p)).toEqual(["/p?hours=6&have=v1", "/p?hours=6"]);
    }
  });
});
