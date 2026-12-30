import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { OpeningModel } from "@/hooks/use-opening";
import { translator } from "@/lib/i18n/core";
import type { WorldSourceNow } from "@/lib/world/answers";
import type { WorldWarning } from "@/lib/world/types";
import { BarButton, barSurface, mayBeAbroad, stripeOf } from "../shell/warning-in-view";
import { abroadBar } from "./abroad-lead";

const NOW = Date.parse("2026-12-29T12:00:00Z");
const H = 3_600_000;
const t = translator("en");
const warning = (word: string, step: number, begins: number, more: Partial<WorldWarning> = {}) =>
  ({ id: `de:${word}`, source: "de", danger: "wind", severity: "Severe", level: { word, step, color: "#e53935" }, ...(step > 2 && { leads: true }), asks: ["Shelter"], sent: "2026-12-29T08:00:00Z", begins: new Date(NOW + begins * H).toISOString(), ends: "2026-12-30T20:00:00Z", where: [], area: null, names: { de: "STURM", en: "STORM" }, url: null, ...more }) as unknown as WorldWarning;
const source = (more: Partial<WorldSourceNow> = {}) => ({ id: "de", issuer: "DWD", zone: "Europe/Berlin", tells: { is: "whole", asOf: NOW }, ...more }) as unknown as WorldSourceNow;
const [red, soon, yellow] = [warning("Red", 3, -1), warning("Violet", 4, 6), warning("Yellow", 1, -1)];
const bar = (here: WorldWarning[], from = source()) => abroadBar(here, [from], NOW, t);

it("says the name, the issuer's level and until when, and no word of ours on what to do", () => {
  expect(bar([red])).toMatchObject({ id: "de:Red", level: null, title: "Wind warning · Red level", words: expect.stringMatching(/^Until /), stripe: "#e53935" });
  expect(JSON.stringify(bar([red]))).not.toMatch(/cover|shelter|safe/i);
  // One that its service doesn't call that grave has none.
  expect(bar([yellow])).toBeNull();
  expect(bar([])).toBeNull();
});

it("names what holds already under one still to come, and leaves out neither doubt nor age", () => {
  expect(bar([soon, yellow])!.words).toMatch(/^From .* until .*\. Already in effect: Wind warning · Yellow level$/);
  expect(bar([{ ...red, maybeWithdrawn: true }])!.title).toBe("Maybe withdrawn: Wind warning · Red level");
  expect(bar([red], source({ tells: { is: "old", asOf: NOW - 20 * H } }))!.words).toMatch(/The warnings of DWD are from 20 hr ago\. There may be newer ones$/);
  // Where the issuer's own name is the title, in its language.
  expect(bar([{ ...red, names: { de: "STURM" } }], source({ ownTitle: true }))).toMatchObject({ title: "STURM · Red level", lang: "de" });
});

it("isn't in the red of ours, and in very large letters leaves its name to Radar's panel, but not for a screen reader", () => {
  const b = bar([red])!;
  expect(barSurface(b.level)).toContain("on-frame");
  expect(stripeOf(b)).toMatchObject({ borderLeft: "10px solid #e53935" });
  const html = (brief: boolean) => renderToStaticMarkup(createElement(BarButton, { bar: b, brief, onPress: () => {}, leads: "Read the warning" }));
  const heard = (h: string) => h.replace(/<[^>]+>/g, "");
  expect(heard(html(true))).toBe(heard(html(false)));
  expect(heard(html(true).replace(/<span class="[^"]*sr-only[^"]*">[^<]*<\/span>/g, ""))).toMatch(/^Until /);
});

it("never stands beside one of the weather service's or Canada's", () => {
  const model = (opening: object) => ({ around: [], place: { name: "Tijuana", lat: 32.5, lon: -117 }, say: { t, now: NOW }, opening: { alerts: [], warning: null, example: null, world: true, kind: "uncovered", ...opening } }) as unknown as OpeningModel;
  expect(mayBeAbroad(model({}))).toBe(true);
  expect(mayBeAbroad(model({ world: false, kind: "unknown" }))).toBe(true);
  expect(mayBeAbroad(model({ world: false, kind: "calm" }))).toBe(false);
  expect(mayBeAbroad(model({ example: "Norman, OK" }))).toBe(false);
  expect(mayBeAbroad(model({ warning: { alert: { id: "a", tags: [] }, level: "red", name: "Tornado Warning", action: "Take cover now" } }))).toBe(false);
});

it("in very large letters leaves out only what Radar's panel names: itself, or the one that holds already", () => {
  expect(bar([red])!.parts).toEqual({ name: "Wind warning · Red level", until: expect.stringMatching(/^Until /) });
  const two = bar([soon, yellow])!;
  expect(two.parts).toEqual({ name: "Already in effect: Wind warning · Yellow level.", until: expect.stringMatching(/^From .* until [^.]*$/), panel: "Wind warning · Yellow level" });
  const html = renderToStaticMarkup(createElement(BarButton, { bar: two, brief: true, onPress: () => {}, leads: "Read the warning" }));
  expect(html).toContain('<span class="sr-only">Already in effect: Wind warning · Yellow level. </span>');
  // Beside the open panel, which has the times.
  const names = renderToStaticMarkup(createElement(BarButton, { bar: two, brief: "names", onPress: () => {}, leads: "Read the warning" }));
  expect(names).toMatch(/font-medium">Already in effect: Wind warning · Yellow level\. <span class="sr-only">From /);
  expect(renderToStaticMarkup(createElement(BarButton, { bar: bar([red])!, brief: "names", onPress: () => {}, leads: "" }))).toBe(renderToStaticMarkup(createElement(BarButton, { bar: bar([red])!, onPress: () => {}, leads: "" })));
  expect(html).toMatch(/tracking-\[-0\.01em\]">Wind warning · Violet level</);
});
