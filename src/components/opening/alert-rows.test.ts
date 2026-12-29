import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Forecast } from "@/lib/api/open-meteo";
import type { WeatherAlert } from "@/lib/api/types";
import { translator } from "@/lib/i18n/core";
import type { Opening, Speaking } from "@/lib/opening";
import { UNIT_PRESETS } from "@/lib/weather/units";
import { withIceThere } from "@/lib/ice-there";
import { OtherAlerts } from "./alert-rows";

const now = Date.parse("2026-12-24T02:48:00Z");
const say = { t: translator("en"), units: { ...UNIT_PRESETS.imperial }, now, timeZone: "America/Chicago" } as Speaking;
const alert = (event: string, tags: string[] = []) =>
  ({ id: event + tags, event, tags, hazards: {}, source: "nws", headline: null, description: "", instruction: null, sent: "2026-12-24T02:36:00Z", expires: "2026-12-24T03:33:00Z", ends: "2026-12-24T03:33:00Z" }) as unknown as WeatherAlert;

/** The low bar under a tornado warning, with these others: the rows in sight, the "+n" and what it's called. */
function bar(others: WeatherAlert[], inline = true) {
  const opening = { warning: {}, alerts: [alert("Tornado Warning"), ...others] } as unknown as Opening;
  const html = renderToStaticMarkup(createElement(OtherAlerts, { opening, say, show: inline ? 1 : 2, inline }));
  const names = (part = "") => [...part.matchAll(/font-\[650\][^"]*">([A-Z][^<]+)</g)].map((m) => m[1]);
  const [shown, hidden] = html.split(/<div id="/);
  return { shown: names(shown), hidden: names(hidden), plus: /aria-label="([^"]*)"/.exec(html)?.[1], label: />\+(?:<!-- -->)?(\d+)/.exec(html)?.[1], line: /\d more<\/button>/.test(html) };
}
const SVR = alert("Severe Thunderstorm Warning"), FLOOD = alert("Flash Flood Warning"), WATCH = alert("Tornado Watch");

describe("the other warnings in the low bar", () => {
  it("has the rest behind a +1 in the second warning's own row, not on a line of its own", () => {
    expect(bar([SVR, FLOOD])).toEqual({ shown: ["Severe Thunderstorm Warning"], hidden: ["Flash Flood Warning"], plus: "1 more warning here: Flash Flood Warning", label: "1", line: false });
    expect(bar([SVR, FLOOD, WATCH])).toMatchObject({ label: "2", plus: "2 more alerts here: Flash Flood Warning, Tornado Watch" });
  });
  it("has none with a single other warning", () => {
    expect(bar([SVR])).toEqual({ shown: ["Severe Thunderstorm Warning"], hidden: [], plus: undefined, label: undefined, line: false });
  });
  it("never puts a tornado warning or an emergency behind it", () => {
    const emergency = alert("Flash Flood Warning", ["FLASH FLOOD EMERGENCY"]);
    expect(bar([alert("Tornado Warning", ["OBSERVED"]), emergency, SVR])).toMatchObject({ shown: ["Tornado Warning", "Flash Flood Emergency"], hidden: ["Severe Thunderstorm Warning"], label: "1" });
    expect(bar([SVR, emergency])).toMatchObject({ shown: ["Severe Thunderstorm Warning", "Flash Flood Emergency"], hidden: [], label: undefined });
  });
  it("counts them on a line of their own in the full list on Daily, and names a watch there", () => {
    const shown = ["Severe Thunderstorm Warning", "Flash Flood Warning"];
    expect(bar([SVR, FLOOD, alert("Wind Advisory")], false)).toMatchObject({ shown, hidden: ["Wind Advisory"], line: true, label: undefined });
    expect(bar([SVR, FLOOD, WATCH], false)).toMatchObject({ shown, hidden: ["Tornado Watch"], line: false, label: undefined });
    const opening = { warning: {}, alerts: [alert("Tornado Warning"), SVR, FLOOD, WATCH] } as unknown as Opening;
    expect(renderToStaticMarkup(createElement(OtherAlerts, { opening, say, show: 2 }))).toContain("Tornado Watch</button>");
  });
});

describe("a winter alert while it snows here", () => {
  const ADVISORY = alert("Winter Weather Advisory"), WIND = alert("Wind Advisory"), FLOODS = alert("Flood Watch"), later = { ...ADVISORY, onset: "2026-12-24T20:00:00Z", expires: "2026-12-25T20:00:00Z", ends: "2026-12-25T20:00:00Z" };
  const list = (alerts: WeatherAlert[], more: object = {}, warning: object | null = null) => {
    const { code = 71, falls = true, ...props } = more as { code?: number; falls?: boolean };
    const opening = { warning, alerts } as unknown as Opening;
    const html = renderToStaticMarkup(createElement(OtherAlerts, { opening: withIceThere({ current: { code, falls } } as unknown as Forecast).current.led?.({ opening }, now).opening ?? opening, say, ...props }));
    const names = (part = "") => [...part.matchAll(/font-\[650\][^"]*">([A-Z][^<]+)</g)].map((m) => m[1]);
    const [shown, hidden] = html.split(/<div id="/);
    return [names(shown), names(hidden)];
  };
  it("isn't behind \"1 more\", and takes one line more at most", () => {
    // Mount Pocono on December 28, 2026.
    expect(list([FLOODS, WIND, ADVISORY])).toEqual([["Flood Watch", "Wind Advisory", "Winter Weather Advisory"], []]);
    expect(list([FLOODS, WIND, alert("Fog Advisory"), ADVISORY, alert("Snow Squall Warning")])).toEqual([["Flood Watch", "Wind Advisory"], ["Fog Advisory", "Winter Weather Advisory", "Snow Squall Warning"]]);
    expect(list([FLOODS, WIND, alert("Freezing Rain Advisory"), ADVISORY])).toEqual([["Flood Watch", "Wind Advisory", "Freezing Rain Advisory"], ["Winter Weather Advisory"]]);
  });
  it("stays there on a dry day, before it begins, as a watch, and in the low bar", () => {
    for (const code of [69, 71, 86, 66, 56]) expect(list([FLOODS, WIND, ADVISORY], { code })[1], `${code}`).toEqual([]);
    for (const dry of [{ code: 61 }, { code: 3 }, { code: 95 }, { falls: false }]) expect(list([FLOODS, WIND, ADVISORY], dry)[1]).toEqual(["Winter Weather Advisory"]);
    expect(list([FLOODS, WIND, later])[1]).toEqual(["Winter Weather Advisory"]);
    expect(list([FLOODS, WIND, alert("Winter Storm Watch")])[1]).toEqual(["Winter Storm Watch"]);
    expect(list([FLOODS, WIND, ADVISORY], { inline: true, show: 1 })[1]).toEqual(["Wind Advisory", "Winter Weather Advisory"]);
  });
  it("never pushes a warning, an order, nor a tornado, thunderstorm or flash flood watch further down", () => {
    for (const event of ["Flood Warning", "Tornado Watch", "Severe Thunderstorm Watch", "Flash Flood Watch", "Civil Emergency Message", "Local Area Emergency", "Evacuation Immediate"]) expect(list([FLOODS, WIND, ADVISORY, alert(event)])[0], event).toEqual(["Flood Watch", "Wind Advisory"]);
    expect(list([SVR, FLOOD, WIND, ADVISORY], {}, {})).toEqual([["Flash Flood Warning", "Wind Advisory", "Winter Weather Advisory"], []]);
  });
});

describe("a warning to act on at the example's place", () => {
  const html = renderToStaticMarkup(createElement(OtherAlerts, { opening: { warning: null, example: "Norman, OK", alerts: [alert("Tornado Warning"), alert("Flood Watch")] } as unknown as Opening, say, onPress: () => {}, pressLabel: "Open radar" }));
  it("leads those who do live there to the steps, with the official text beside it", () => {
    expect(html).toMatch(/Norman, OK: Tornado Warning<.*Are you there\? See what to do<.*What to do now<.*Read it/);
    expect(html).not.toContain("Open radar");
    // Without a press.
    expect(html).toMatch(/If you&#x27;re there: take cover now\. In a mobile home or outdoors: go to the closest sturdy building\.<.*Are you there/);
    expect(html.split("Flood Watch")[1]).not.toContain("Are you there");
  });
});

describe("what a watch, a warning and an advisory mean", () => {
  const rows = (o: object, inline = false) => renderToStaticMarkup(createElement(OtherAlerts, { opening: { alerts: [alert("Flood Watch"), alert("Flood Warning")], ...o } as unknown as Opening, say, inline }));
  it("stands under the name and the time, where no warning leads", () => {
    expect(rows({ warning: null })).toMatch(/Flood Watch<.*until 9:33.*Flooding is possible.*Flood Warning<.*Flooding now or soon/);
  });
  it("stands under a flash flood warning too", () => {
    expect(rows({ warning: { level: "orange" }, alerts: [alert("Flash Flood Warning"), alert("Flood Watch")] })).toMatch(/Flood Watch<.*Flooding is possible/);
  });
  it("takes no line from a red warning that leads, nor in the low bar", () => {
    expect(rows({ warning: { level: "red" }, alerts: [alert("Tornado Warning"), alert("Flood Watch")] })).not.toContain("Flooding");
    expect(rows({ warning: null }, true)).not.toContain("Flooding");
  });
  it("lets the button go under the name with very large text", () => {
    expect(renderToStaticMarkup(createElement(OtherAlerts, { opening: { warning: null, alerts: [alert("Flood Watch")] } as unknown as Opening, say, onPress: () => {} }))).toMatch(/min-h-\[52px\][^"]*flex-wrap/);
  });
});
