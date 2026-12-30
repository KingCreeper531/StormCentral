import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import type { OpeningModel } from "@/hooks/use-opening";
import type { WorldPlaceNow } from "@/lib/world/answers";
import { ShortLead, WorldPart } from "./world-place";

const NOW = Date.parse("2026-12-29T12:00:00Z");
const MIN = 60_000;
const web = vi.hoisted(() => ({ data: undefined as unknown, large: false }));
vi.mock("@/hooks/use-now", () => ({ useNow: () => NOW }));
vi.mock("@/hooks/use-world-warnings", () => ({ TOO_OLD_MS: 600_000, useWorldPlace: () => ({ data: web.data, dataUpdatedAt: NOW }), useWorldWords: () => ({ data: undefined }) }));

type W = WorldPlaceNow["warnings"][number];
const warning = (id: string, step: number, word: string, begins: number, more: Partial<W> = {}) =>
  ({ id: `de:${id}`, source: "de", danger: "wind", severity: "Severe", level: { word, step, color: "#123456" }, ...(step > 2 && { leads: true }), asks: [], sent: "2026-12-29T08:00:00Z", begins: new Date(NOW + begins * 60 * MIN).toISOString(), ends: "2026-12-30T20:00:00Z", where: [], area: null, names: { de: `NAME-${id}` }, url: null, ...more }) as unknown as W;
const [violet, red, orange, yellow] = [warning("violet", 4, "Violet", 6), warning("red", 3, "Red", -1), warning("orange", 2, "Orange", 6), warning("yellow", 1, "Yellow", -1)];

const say = (warnings: W[], tells: object = { is: "whole", asOf: NOW }) => (web.data = { warnings, sources: [{ id: "de", countries: ["DE"], issuer: "DWD", zone: "Europe/Berlin", tells, undrawn: [], credit: "DWD", license: { name: "x", url: null }, page: "https://www.dwd.de/" }], home: "ours" });
const model = { place: { lat: 52.5, lon: 13.4, name: "Berlin" }, say: { now: NOW }, opening: { kind: "checking", alerts: [], warning: null } } as unknown as OpeningModel;
/** What is seen; `heard`: with what only a screen reader has. */
const drawn = (is: "first" | "line", bar = false, heard = false) => renderToStaticMarkup(createElement(WorldPart, { is, bar, large: web.large, model, onPress: () => {}, otherwise: null })).replace(heard ? "" : /<span class="[^"]*sr-only[^"]*">[^<]*<\/span>/g, "").replace(/&#x27;/g, "'").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const everywhere = () => [drawn("first"), drawn("first", true)];

beforeEach(() => void (web.large = false));

it("the graver one still to come is first, and what holds now under it", () => {
  say([violet, red]);
  for (const text of everywhere()) expect(text).toMatch(/Violet level.*Already in effect: Wind warning · Red level\. Until /);
  // The bar has both: the sheet under it only a name, of the one that holds.
  expect(drawn("line")).toMatch(/^\|Wind warning · Red level\|$/);
  say([orange, yellow]);
  for (const text of everywhere()) expect(text).toBe("");
  expect(drawn("line")).toMatch(/Orange level\|From .*\|Already in effect: Wind warning · Yellow level\. Until [^|]*\|$/);
});

it("in large letters the closed sheet has the first one's name and how many more there are", () => {
  web.large = true;
  say([orange, yellow]);
  expect(drawn("line")).toBe("|Wind warning · Orange level|and 1 more|");
  // A screen reader hears all of it.
  expect(drawn("line", false, true)).toMatch(/Orange level.*From .*Already in effect: Wind warning · Yellow level\. Until /);
  say([orange, yellow, { ...yellow, id: "de:third" }]);
  expect(drawn("line")).toBe("|Wind warning · Orange level|and 2 more|");
  // The one that the bar over the map names counts as said only when another stands here.
  say([violet, red]);
  expect(drawn("line")).toBe("|Wind warning · Red level|");
  say([violet, red, yellow]);
  expect(drawn("line")).toBe("|Wind warning · Red level|and 1 more|");
  say([yellow]);
  expect(drawn("line")).toBe("|Wind warning · Yellow level|");
});

it("one that may have been withdrawn is never said to be in effect", () => {
  const doubt = /It may have been withdrawn\. Until you know, act as if it's on\. Check with DWD\./;
  say([violet, { ...red, maybeWithdrawn: true }]);
  for (const text of [...everywhere(), drawn("line")]) expect(text).not.toMatch(/Already in effect/);
  for (const text of everywhere()) expect(text).toMatch(new RegExp(`\\|Maybe withdrawn: Wind warning · Red level\\. Until [^|]*\\|${doubt.source}`));
  // In large letters the sheet can lie over the bar's words.
  expect(drawn("line")).toMatch(/^\|Maybe withdrawn: Wind warning · Red level\|$/);
  // Said of the leading one, it stands before the other's line.
  say([{ ...violet, maybeWithdrawn: true }, red]);
  for (const text of everywhere()) expect(text).toMatch(new RegExp(`${doubt.source}.*Already in effect`));
  // Both: the sentence once.
  say([{ ...violet, maybeWithdrawn: true }, { ...red, maybeWithdrawn: true }]);
  for (const text of everywhere()) expect(text.match(new RegExp(doubt, "g"))).toHaveLength(1);
  // The closed sheet has the short words at every size: the sentences of two would push the first name off a small screen.
  say([orange, { ...yellow, maybeWithdrawn: true }]);
  expect(drawn("line")).toMatch(/Orange level\|From .*\|Maybe withdrawn: Wind warning · Yellow level\. Until [^|]*\|$/);
  say([{ ...yellow, maybeWithdrawn: true }]);
  expect(drawn("line")).toMatch(/^\|Maybe withdrawn: Wind warning · Yellow level\|Until [^|]*\|$/);
  web.large = true;
  say([orange, { ...yellow, maybeWithdrawn: true }]);
  expect(drawn("line")).toBe("|Wind warning · Orange level|and 1 more|");
  expect(drawn("line", false, true)).toMatch(/Maybe withdrawn: Wind warning · Yellow level/);
  say([{ ...orange, maybeWithdrawn: true }, yellow]);
  expect(drawn("line")).toBe("|Maybe withdrawn: Wind warning · Orange level|and 1 more|");
  say([{ ...yellow, maybeWithdrawn: true }]);
  expect(drawn("line")).toBe("|Maybe withdrawn: Wind warning · Yellow level|");
});

it("an old list says so wherever its warnings lead, but not for the seconds after our server has started", () => {
  const old = { is: "old", asOf: NOW - 20 * 60 * MIN };
  const said = /The warnings of DWD are from 20 hr ago\. There may be newer ones\./;
  say([violet, red], old);
  // Once, after both of them.
  for (const text of everywhere()) {
    expect(text.match(new RegExp(said, "g"))).toHaveLength(1);
    expect(text.search(said)).toBeGreaterThan(text.indexOf("Already in effect"));
  }
  expect(drawn("line")).not.toMatch(/ago/);
  say([orange, yellow], old);
  expect(drawn("line")).toMatch(/Its list is from 20 hr ago\./);
  web.large = true;
  expect(drawn("line", false, true)).toMatch(/Its list is from 20 hr ago\.\|/);
  web.large = false;
  // At a border, of two lists: the older time.
  say([orange, { ...yellow, id: "pl:1", source: "pl" }], { is: "whole", asOf: NOW });
  const data = web.data as WorldPlaceNow;
  data.sources.push({ ...data.sources[0]!, id: "pl", issuer: "IMGW", tells: old } as unknown as (typeof data.sources)[number]);
  expect(drawn("line")).toMatch(/\|One of the lists is from 20 hr ago\.\|$/);
  for (const [minutes, looking, tells] of [[5, true, false], [5, false, true], [20 * 60, true, true]] as const) {
    const asOf = NOW - minutes * MIN;
    say([violet, red], { is: "old", asOf, ...(looking && { looking }) });
    for (const text of everywhere()) expect([minutes, looking, /There may be newer ones/.test(text)]).toEqual([minutes, looking, tells]);
  }
});

it("while the NWS hasn't answered near its border, what is out stands under \"Checking\", and nothing else is said", () => {
  const checking = { ...model, opening: { ...model.opening, world: true, notice: { about: "checking", title: "Checking warnings", detail: "" } } } as unknown as OpeningModel;
  const foot = () => renderToStaticMarkup(createElement(WorldPart, { is: "place", model: checking, otherwise: "Checking warnings" })).replace(/<[^>]+>/g, "|");
  say([]);
  expect(foot()).toBe("Checking warnings");
  say([yellow]);
  expect(foot()).toMatch(/^Checking warnings.*Official warnings here.*Yellow level/);
  // Nor that there's none here, where only the next town or some part of the country has one.
  for (const [where, title] of [["near", "Official warnings nearby"], ["somewhere", "Somewhere in the country"]] as const) {
    say([{ ...yellow, [where]: true }]);
    const none = /No weather warning|No warnings/;
    expect(foot()).toMatch(new RegExp(`^Checking warnings.*${title}.*Yellow level`));
    expect(foot()).not.toMatch(none);
    // Said once it has answered, or doesn't cover the place.
    expect(renderToStaticMarkup(createElement(WorldPart, { is: "place", model, otherwise: null }))).toMatch(none);
  }
});

it("an issuer's own name keeps its language, also behind 'maybe withdrawn'", () => {
  say([{ ...yellow, danger: "other", maybeWithdrawn: true }]);
  expect(renderToStaticMarkup(createElement(WorldPart, { is: "line", model, onPress: () => {}, otherwise: null }))).toContain('Maybe withdrawn: <span lang="de">NAME-yellow</span> · Yellow level');
});

it("where only warnings for the sea have no place on the map, the land is told that it has none", () => {
  const quiet = () => renderToStaticMarkup(createElement(WorldPart, { is: "line", bar: false, model: { ...model, opening: { ...model.opening, kind: "uncovered" } } as OpeningModel, onPress: () => {}, otherwise: null })).replace(/&#x27;/g, "'");
  const partial = { is: "partial", asOf: NOW, unread: false, undrawn: true };
  say([], { ...partial, sea: true });
  expect(quiet()).toContain("No warning for land from DWD here right now. There are some for the sea.");
  // At sea the sea comes first.
  web.data = { ...(web.data as object), offLand: true };
  expect(quiet()).toContain("There are warnings for the sea from DWD. None for land here right now.");
  say([], partial);
  expect(quiet()).toContain("Some warnings of DWD can't be placed. There may be one here.");
  // Of what couldn't be read nobody knows whether it's for the sea.
  say([], { ...partial, unread: true, sea: true });
  expect(quiet()).toContain("We may be missing a warning here");
});

it("over a phone's map in very large letters the leading one is its name, its level and until when, with a press for the rest", () => {
  say([violet, red]);
  const source = (web.data as WorldPlaceNow).sources[0]!;
  const html = (more: object = {}) => renderToStaticMarkup(createElement(ShortLead, { lead: violet!, holds: red, source, from: source, title: "OFFICIAL WARNING of HURRICANE-FORCE GUSTS", lang: "en", now: NOW, ...more })).replace(/&#x27;/g, "'");
  const seen = (h: string) => h.replace(/<div class="sr-only">.*?<\/div>/g, "").replace(/<span class="sr-only">[^<]*<\/span>/g, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
  // What holds already stays, in few words.
  expect(seen(html())).toMatch(/^\|Wind warning · Violet level\|From [^|]*\|Already in effect: Wind warning · Red level\|$/);
  // Heard as ever: the issuer's headline, who issued it, when the other one ends, and where a press leads.
  expect(html()).toMatch(/OFFICIAL WARNING of HURRICANE-FORCE GUSTS.*Issued .* by DWD.*<button.*The issuer's own text/);
  expect(html()).toMatch(/Red level<span class="sr-only">\. Until /);
  expect(seen(html({ lead: red, holds: undefined, from: undefined }))).toMatch(/^\|Wind warning · Red level\|Until [^|]*\|$/);
  // Doubt and age are never left out.
  expect(seen(html({ lead: { ...red, maybeWithdrawn: true }, holds: undefined, from: undefined }))).toMatch(/^\|Maybe withdrawn: Wind warning · Red level\|/);
  expect(seen(html({ source: { ...source, tells: { is: "old", asOf: NOW - 20 * 60 * MIN } } }))).toMatch(/The warnings of DWD are from 20 hr ago/);
});
