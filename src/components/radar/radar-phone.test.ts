import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { OpeningModel } from "@/hooks/use-opening";
import { PhoneSheet, type PhoneSheetProps } from "./radar-phone";
import type { RadarData } from "./use-radar-data";

/** The phone, by the media queries that hold on it. */
let holds: string[] = [];
const said = vi.hoisted(() => ({ text: "Radar shows nothing within 60 mi.", silent: false, age: null as string | null }));
vi.mock("@/hooks/use-media-query", () => ({ useMediaQuery: (q: string) => holds.includes(q), useIsDesktop: () => false }));
/** 1rem as it's drawn, and everything else that measures itself; 0 before anything has. */
let drawn = 0;
vi.mock("@/hooks/use-height", () => ({ useHeight: () => [() => {}, drawn] }));
vi.mock("./loop-context", () => ({ useLoop: () => ({ loop: { playing: true, index: 0, liveCount: 1, frames: [], toggle: () => {} } }) }));
vi.mock("../opening/warnings-age", () => ({ useWarningsAge: () => said.age }));
vi.mock("./reading-line", () => ({ ReadingLine: () => null, useReadingText: () => said.text, useRadarSilent: () => said.silent }));

vi.mock("../shell/place-header", () => ({ useExampleTitle: () => null, usePlaceName: () => "Norman" }));
vi.mock("./radar-panel", () => ({ DetailBox: () => null, DetailHeader: () => null, PanelTabs: () => null, TabBody: () => null }));

const LARGE = "(max-width: 13.5rem), (max-height: 13.5rem)";
const LOW = "(max-height: 24rem)";
const quiet = { opening: { kind: "quiet", warning: null, notice: null }, tracks: [], trackNote: null, trackNoteBrief: null, marks: [], unshown: [] } as unknown as OpeningModel;
const NOTE = "It can be here any minute. The radar track isn’t clear enough for a time.";
const warned = { ...quiet, opening: { ...quiet.opening, kind: "warning", warning: { alert: {} } }, trackNote: NOTE, trackNoteBrief: "It can be here any minute." } as unknown as OpeningModel;
const data = { now: 0, placeName: "Norman", radiusKm: 160, archived: false, liveCells: [], alerts: { ranked: [], allAsked: true, warningsFailed: false, warningsOld: false, national: { data: {} } } } as unknown as RadarData;

const atRest = (opening: OpeningModel, more: Partial<PhoneSheetProps> = {}) =>
  renderToStaticMarkup(
    createElement(PhoneSheet, { data, opening, mapped: true, items: [], tab: "alerts", selection: null, detail: null, tabsInFront: false, detent: "peek", barCovered: false, actions: {}, onTab() {}, onBack() {}, onDetent() {}, onOpen() {}, onLayout() {}, ...more } as unknown as PhoneSheetProps),
  ).split("data-sheet-body")[0]!;
/** What's seen of it. */
const seen = (html: string) => html.replace(/<span class="[^"]*sr-only[^"]*">.*?<\/span>/g, "").replace(/<[^>]+>/g, " ").replace(/\u00a0/g, " ");

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  holds = [];
  drawn = 0;
  Object.assign(said, { text: "Radar shows nothing within 60 mi.", silent: false, age: null });
});

it("at rest says it all at the usual text size", () => {
  expect(seen(atRest(quiet))).toContain("Radar shows nothing within 60 mi.");
  expect(seen(atRest(warned))).toContain(NOTE);
});

it("says that the nearest radar is silent also when another warning has the line", () => {
  const SILENT = "The nearest radar, PAPD, hasn’t sent a picture for over an hour. Rain near you could be missing here.";
  const alert = { id: "w", event: "Winter Weather Advisory", source: "nws", severity: "Moderate", tags: [], hazards: {}, color: "#7b68ee", headline: "", description: "", areaDesc: "Fairbanks, AK", sent: "2026-12-28T12:00:00Z", expires: "2026-12-29T12:00:00Z", ends: null };
  const ranked = [{ alert, inside: false, distanceKm: 40 }];
  const beside = () => seen(atRest(quiet, { data: { ...data, now: Date.parse("2026-12-28T18:00:00Z"), warningZone: "America/Anchorage", alerts: { ...data.alerts, ranked } } as unknown as RadarData }));
  expect(beside()).toContain("Winter Weather Advisory");
  expect(beside()).not.toContain(said.text);
  Object.assign(said, { text: SILENT, silent: true });
  expect(beside()).toContain(SILENT);
  // Once is enough where it's the line's own second one.
  expect(seen(atRest(quiet)).split(SILENT)).toHaveLength(2);
});

it("does the same where the phone draws the letters larger and no query hears of it: the sheet lay over What to do", () => {
  vi.stubGlobal("window", { innerWidth: 360, innerHeight: 740 });
  vi.stubGlobal("document", { createElement: () => ({ style: {}, getBoundingClientRect: () => ({ height: 52 }), remove() {} }), body: { appendChild() {} } });
  drawn = 26;
  expect(seen(atRest(warned))).toContain(NOTE);
  // Android's 130 % on top of our "Larger".
  drawn = 27;
  expect(seen(atRest(warned))).toContain("It can be here any minute.");
  expect(seen(atRest(warned))).not.toContain(NOTE);
  // One nearby has no slab over the map: whom to follow stays in sight here.
  const near = { ...warned, opening: { ...warned.opening, kind: "quiet", warning: null } } as unknown as OpeningModel;
  expect(seen(atRest(near))).toContain(NOTE);
  // Nor is there anything to cover then: it says it all.
  expect(seen(atRest(quiet))).toContain("Radar shows nothing within 60 mi.");
});

it("with large text leaves the map its room under a warning: one line, the rest a press away", () => {
  holds = [LARGE];
  const text = seen(atRest(warned));
  expect(text).toContain("It can be here any minute.");
  expect(text).not.toContain("Storm tracking");
  expect(text).not.toContain(NOTE);
  // The rest is told to a screen reader.
  expect(atRest(warned)).toContain(NOTE);
  expect(seen(atRest({ ...warned, trackNoteBrief: "Another storm is over you now." }))).toContain("Another storm is over you now.");
  expect(text).toContain("Layers");
});

it("with large text has its second line only where there's room, and for a screen reader always", () => {
  holds = [LARGE];
  expect(seen(atRest(quiet))).toContain("Radar shows nothing");
  holds = [LARGE, LOW];
  expect(seen(atRest(quiet))).toContain("No tornado or thunderstorm warnings nearby");
  expect(seen(atRest(quiet))).not.toContain("Radar shows nothing");
  expect(atRest(quiet)).toContain("Radar shows nothing");
  holds = [LARGE];
  expect(seen(atRest({ ...quiet, opening: { ...quiet.opening, kind: "storm" } } as unknown as OpeningModel))).not.toContain("Radar shows nothing");
});

it("with large text \"none\" keeps its age in sight, however little room there is", () => {
  const old = { ...data, alerts: { ...data.alerts, checked: "National Weather Service, checked 6 min ago" } } as unknown as RadarData;
  for (const how of [[], [LARGE], [LARGE, LOW]]) {
    holds = how;
    expect(seen(atRest(quiet, { data: old }))).toMatch(/No tornado or thunderstorm warnings nearby\s+National Weather Service, checked 6 min ago/);
  }
  // The strip over the map says it already: twice would leave no map. With usual letters there's room.
  said.age = "Warnings as of 9:49 PM, the weather service isn't answering";
  expect(seen(atRest(quiet, { data: old }))).not.toContain("checked");
  holds = [];
  expect(seen(atRest(quiet, { data: old }))).toContain("checked 6 min ago");
});

it("with large text and a warning keeps the next storm's time in sight, and says of one that passes that it's close by", () => {
  holds = [LARGE];
  const storm = (id: string, from: "arriving" | "passing", minutes: number) => ({ id, from, minutes, at: minutes * 60_000, storm: { id }, plain: { head: "", rest: "" } });
  const line = (...tracks: object[]) => atRest({ ...warned, trackNote: null, tracks } as unknown as OpeningModel);
  const html = line(storm("a", "passing", 9), storm("b", "arriving", 40), storm("c", "arriving", 24));
  expect(seen(html)).toContain("Storm in 24 min");
  expect(seen(html)).not.toContain("Storm tracking");
  // An estimate looks like one everywhere, and is called one.
  expect(html).toMatch(/text-est[^>]*>Storm in 24\u00a0min/);
  expect(html).toContain("Our estimate. Follow official warnings.");
  expect(seen(line(storm("a", "passing", 9)))).toContain("Storm close by in 9 min");
  // What is no storm isn't called one here.
  const echo = seen(line({ ...storm("e", "arriving", 14), storm: { id: "e", echo: true }, title: "Rain or snow", time: "4:41 PM" }));
  expect(echo).toContain("Rain or snow: 4:41 PM");
  expect(echo).not.toContain("Storm in");
  expect(seen(line(storm("c", "arriving", 0)))).toContain("Storm here now");
  // An ordinary one whose minutes don't hold has none here either.
  expect(seen(line({ ...storm("c", "arriving", 24), vague: true }))).toContain("Storm within the hour, maybe soon");
  expect(seen(line({ ...storm("c", "arriving", 40), vague: true }))).not.toMatch(/maybe soon|40/);
});

it("with large text says under a storm warning that it can be any minute, not the radar's time", () => {
  holds = [LARGE];
  const storm = { id: "c", from: "arriving", minutes: 24, at: 24 * 60_000, storm: { id: "c" }, plain: { head: "", rest: "" } };
  const html = atRest({ ...warned, trackNote: null, soon: "It can be here any minute.", tracks: [storm] } as unknown as OpeningModel);
  expect(seen(html)).toContain("It can be here any minute.");
  expect(seen(html)).not.toContain("24");
  // The open sheet has it, and a screen reader is told.
  expect(html).toContain("Storm in 24\u00a0min. Our estimate. Follow official warnings.");
  // One overhead comes before either.
  const over = atRest({ ...warned, trackNote: "Another storm is over you now.", trackNoteBrief: "Another storm is over you now.", soon: "It can be here any minute.", tracks: [storm] } as unknown as OpeningModel);
  expect(seen(over)).toContain("Another storm is over you now.");
  expect(over).toContain("Storm in 24\u00a0min. Our estimate. Follow official warnings.");
});

it("with large text under a storm that leads without a warning names the next one, not the same again", () => {
  const storm = (id: string, minutes: number) => ({ id, from: "arriving", minutes, at: minutes * 60_000, storm: { id }, plain: { head: "", rest: "" } });
  const led = (...tracks: object[]) => ({ ...quiet, opening: { ...quiet.opening, kind: "storm", storm: { storm: { id: "a" } } }, tracks }) as unknown as OpeningModel;
  holds = [LARGE];
  const text = seen(atRest(led(storm("a", 12), storm("b", 31))));
  expect(text).toContain("Storm in 31 min");
  expect(text).not.toContain("12");
  // Alone, it's all said above.
  expect(seen(atRest(led(storm("a", 12))))).not.toContain("Storm in");
});

it("still says in the open sheet that a storm was lost from sight: \"No warnings\" stood there in its place", () => {
  const lost = { ...quiet, trackNote: "A storm was due here about 8:52 AM. Its radar has gone silent, so we can't see it now.", trackNoteBrief: "A storm was due here about 8:52 AM. We can't see it now.", say: { t: (s: string) => s } } as unknown as OpeningModel;
  const open = (tab: string) =>
    renderToStaticMarkup(
      createElement(PhoneSheet, { data, opening: lost, mapped: true, items: [], tab, selection: null, detail: null, tabsInFront: false, detent: "half", barCovered: false, actions: {}, onTab() {}, onBack() {}, onDetent() {}, onOpen() {}, onLayout() {} } as unknown as PhoneSheetProps),
    ).split("data-sheet-body")[1]!;
  expect(open("storms")).toContain("Its radar has gone silent");
  // With large text the whole of it was taller than a small phone, its first words above the screen.
  holds = [LARGE];
  expect(seen(atRest(lost))).toMatch(/We can.{1,6}t see it now/);
  expect(seen(atRest(lost))).not.toContain("gone silent");
  expect(atRest(lost)).toContain("gone silent");
});

it("folds under a slab that says it all, and only then", () => {
  const alert = { id: "w", event: "Flash Flood Warning", color: "#8b0000", tags: [] };
  const ranked = [{ alert, inside: true, distanceKm: 0 }];
  const led = { ...quiet, opening: { ...quiet.opening, kind: "orange", warning: { alert }, alerts: [alert] } } as unknown as OpeningModel;
  const near = (list: object[]) => ({ ...data, alerts: { ...data.alerts, ranked: list } }) as unknown as RadarData;
  const html = atRest(led, { data: near(ranked) });
  expect(seen(html)).not.toContain("Flash Flood Warning");
  expect(html).toContain('aria-label="Radar &amp; layers"');
  // One that the slab doesn't name, a storm on its way, the play button in it: the line stays.
  expect(seen(atRest({ ...quiet, opening: { ...quiet.opening, alerts: [] }, say: {} } as unknown as OpeningModel, { data: near(ranked) }))).toContain("Flash Flood Warning");
  expect(seen(atRest({ ...led, trackNote: NOTE, trackNoteBrief: NOTE } as unknown as OpeningModel, { data: near(ranked) }))).toContain(NOTE);
  expect(seen(atRest(led, { data: near(ranked), barCovered: true }))).toContain("Flash Flood Warning");
  holds = [LARGE];
  expect(seen(atRest(led, { data: near(ranked) }))).toContain("Flash Flood Warning");
});

it("says how many warnings are near when it folds under one at the place", () => {
  const alert = { id: "w", event: "Flash Flood Warning", color: "#8b0000", tags: [] };
  const beside = { alert: { id: "t", event: "Tornado Warning", color: "#ff0000", tags: [] }, inside: false, distanceKm: 22 };
  const led = { ...quiet, opening: { ...quiet.opening, kind: "orange", warning: { alert }, alerts: [alert] } } as unknown as OpeningModel;
  const all = { ...data, alerts: { ...data.alerts, ranked: [{ alert, inside: true, distanceKm: 0 }, beside] } } as unknown as RadarData;
  expect(seen(atRest(led, { data: all }))).toContain("1 more warning nearby");
});

it("doesn't fold under a storm's warning before its tracks have answered", () => {
  const alert = { id: "w", event: "Tornado Warning", color: "#ff0000", tags: [] };
  const led = { ...quiet, opening: { ...quiet.opening, kind: "red", warning: { alert }, alerts: [alert] } };
  const here = { ...data, alerts: { ...data.alerts, ranked: [{ alert, inside: true, distanceKm: 0 }] } } as unknown as RadarData;
  const foot = (trackStatus: string) => seen(atRest({ ...led, trackStatus } as unknown as OpeningModel, { data: here }));
  expect(foot("loading")).toContain("Tornado Warning");
  expect(foot("ready")).not.toContain("Tornado Warning");
  expect(foot("failed")).not.toContain("Tornado Warning");
});
