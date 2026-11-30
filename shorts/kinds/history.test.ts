import { describe, expect, it } from "vitest";
import type { CaseData } from "../radar-archive";
import { narration } from "../narration";
import { EVENTS, eventFor, historyVideo, loopTimes, timeOnly, townKm, yearsAgo, type HistoryEvent } from "./history";

const mayfield = EVENTS.find((e) => e.id === "mayfield-2021")!;

describe("On This Day catalog", () => {
  it.each(EVENTS.map((e) => [e.id, e] as const))("%s is complete and consistent", (_, e: HistoryEvent) => {
    expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(e.site).toMatch(/^K[A-Z]{3}$/);
    // The peak is part of the loop, and the loop is short enough to read (about 20 scans at most).
    expect(Date.parse(e.peak)).toBeGreaterThanOrEqual(Date.parse(e.loop.from));
    expect(Date.parse(e.peak)).toBeLessThanOrEqual(Date.parse(e.loop.to) + 60_000);
    expect(loopTimes(e.loop.from, e.loop.to).length).toBeLessThanOrEqual(20);
    // The town is on the picture, inside its edges.
    const t = townKm(e);
    expect(Math.abs(t.x)).toBeLessThan(e.view.widthKm / 2 - 5);
    expect(Math.abs(t.y)).toBeLessThan(e.view.heightKm / 2 - 5);
    // Taller than wide, for a Short.
    expect(e.view.heightKm).toBeGreaterThanOrEqual(e.view.widthKm);
    expect(e.facts).toHaveLength(3);
    expect(e.lines.facts).toHaveLength(3);
    if (e.reveal) expect(e.lines.reveal).toBeTruthy();
    // Every fact comes from an NWS page.
    expect(e.source.url).toMatch(/^https:\/\/www\.weather\.gov\//);
  });

  it("has one event per calendar day at most", () => {
    const days = EVENTS.map((e) => e.date.slice(5));
    expect(new Set(days).size).toBe(days.length);
  });
});

describe("eventFor", () => {
  it("finds the event on its anniversary, not on other days or the day itself", () => {
    expect(eventFor("2026-12-10")?.id).toBe("mayfield-2021");
    expect(eventFor("2026-12-11")).toBeNull();
    expect(eventFor("2021-12-10")).toBeNull();
  });
});

describe("helpers", () => {
  it("counts the years in words for the narrator and in figures on screen", () => {
    expect(yearsAgo(mayfield, "2026-12-10")).toEqual({ n: 5, screen: "5 YEARS AGO TODAY", spoken: "Five years ago today" });
    expect(yearsAgo(mayfield, "2022-12-10").screen).toBe("1 YEAR AGO TODAY");
    expect(yearsAgo(mayfield, "2041-12-10").spoken).toBe("20 years ago today");
  });

  it("takes loop times every 4.5 minutes, ending exactly at the end", () => {
    const t = loopTimes("2021-12-11T03:00:00Z", "2021-12-11T03:30:00Z");
    expect(t.at(-1)).toBe("2021-12-11T03:30:00.000Z");
    expect(Date.parse(t[1]!) - Date.parse(t[0]!)).toBe(4.5 * 60_000);
    expect(Date.parse(t[0]!)).toBeGreaterThanOrEqual(Date.parse("2021-12-11T03:00:00Z"));
  });

  it("keeps the time of a scan label", () => {
    expect(timeOnly("Dec 10, 2021, 9:29 PM CST")).toBe("9:29 PM CST");
  });

  it("places the town east and south of the centre as positive km", () => {
    const e = { ...mayfield, view: { ...mayfield.view, lat: 37, lon: -89 }, town: { name: "X", lat: 36.9, lon: -88.9 } };
    const t = townKm(e);
    expect(t.x).toBeGreaterThan(0);
    expect(t.y).toBeGreaterThan(0);
  });
});

describe("the video", () => {
  const grid = { w: 1, h: 1, data: "AA==" };
  const peak: CaseData = {
    site: "KPAH", place: "Mayfield", time: "2021-12-11T03:29:39Z", label: "Dec 10, 2021, 9:29 PM CST", widthKm: 64, heightKm: 70, res: 0.25,
    radar: { x: -10, y: -30 }, grids: { ref: grid, cc: grid }, points: { debris: { x: 2, y: 3 } },
  };
  const v = historyVideo(mayfield, "2026-12-10", [{ time: peak.time, label: "9:29 PM CST", ref: grid }], peak);

  it("is a Short in its own playlist, citing its source", () => {
    expect(v.template).toBe("history.html");
    expect(v.title).toBe("The Mayfield tornado: 5 years ago today, on radar #shorts");
    expect(v.title.length).toBeLessThanOrEqual(100);
    expect(v.es.title).toContain("hace 5 años");
    expect(v.playlist).toBe("On This Day in Weather");
    expect(v.description).toContain(mayfield.source.url);
    expect(v.data).toMatchObject({ ago: "5 YEARS AGO TODAY", radarName: "Paducah", reveal: "debris", peak: { label: "9:29 PM CST" } });
  });

  it("is narrated from the catalog's lines, in order", () => {
    const cues = narration(v);
    expect(cues[0]?.text).toBe("Five years ago today, at 9:26 at night, a violent tornado hit Mayfield, Kentucky.");
    expect(cues.map((c) => c.text)).toContain("Can you spot the tornado?");
    expect(cues).toHaveLength(7);
    for (let i = 1; i < cues.length; i++) expect(cues[i]!.at).toBeGreaterThan(cues[i - 1]!.at);
  });
});
