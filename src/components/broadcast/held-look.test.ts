import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { keepPicture } from "@/lib/broadcast/held";
import { airFormat, layoutAir } from "@/lib/broadcast/layout";
import { DEFAULT_LOOK } from "@/lib/broadcast/look";
import { airModel, type AirInput } from "@/lib/broadcast/model";
import { translator } from "@/lib/i18n";
import { useBroadcastStore } from "@/store/broadcast-store";
import { AirPicture } from "./air-picture";

const LOGO = "data:image/png;base64,T0xE";
const OTHER = "data:image/png;base64,TkVX";
const measure = (text: string, size: number) => text.length * size * 0.5;
const drawn = (input: AirInput) => {
  // Rendering on the server reads the store's first state.
  const html = renderToStaticMarkup(createElement(AirPicture, { layout: layoutAir(airModel(input), airFormat(1920, 1080), measure, "bottom") }));
  return /<image href="([^"]+)"/.exec(html)?.[1];
};
/** What the picture says with this logo at the station. */
const said = (logo: string | null): AirInput => {
  Object.assign(useBroadcastStore.getInitialState(), { logo });
  const { name, tagline, accent } = useBroadcastStore.getInitialState();
  return {
    t: translator("en"),
    now: Date.parse("2026-06-01T20:00:00Z"),
    dark: false,
    sign: "live",
    station: { name, tagline, accent, logo },
    parts: { bug: true, clock: true, counts: true, lower: true, ticker: true },
    look: DEFAULT_LOOK,
    radar: null,
    warnings: [],
    state: "ready",
    lead: null,
    place: "Culbertson, NE",
    nearby: { warnings: 0, other: null, all: true, covered: true },
    turn: 0,
  };
};

describe("the logo of a picture that's held", () => {
  it("stays when another one is picked for the next picture", () => {
    const kept = keepPicture(null, { held: true, ready: true, said: said(LOGO) });
    expect(drawn(kept!)).toBe(LOGO);
    const next = said(OTHER);
    expect(drawn(keepPicture(kept, { held: true, ready: true, said: next })!)).toBe(LOGO);
    expect(drawn(next)).toBe(OTHER);
  });
  it("is the app's own where the station has none", () => {
    expect(drawn(said(null))).toBe("/icon.svg");
  });
});
