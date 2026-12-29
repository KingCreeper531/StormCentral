import { describe, expect, it } from "vitest";
import "../i18n/all";
import { translator } from "../i18n/core";
import { isSameSpot } from "../same-spot";
import { placesFor, type Mine } from "./my-place";
import type { AlertRule, AlertSettings, SavedPlace } from "./types";
import { warnedFor, warnedText } from "./warned-for";
import { watchedPlaces, watchesNothing } from "./watch";

const place = (name: string, lat: number, source = "search") => ({ name, lat, lon: -90, country: "US", source });
const [BOSTON, MIAMI, TAMPA, EXAMPLE] = [place("Boston, MA", 42), place("Miami, FL", 26), place("Tampa, FL", 28), place("Norman, OK", 35, "default")];
const save = ({ name, lat, lon, country }: ReturnType<typeof place>): SavedPlace => ({ id: name, name, lat, lon, country });
const MORE = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => save(place(`Town ${i}`, 44 + i)));
const [en, es] = [translator("en"), translator("es")];

const homes = [undefined, BOSTON, { ...BOSTON, name: "My location", source: "gps" }].map((p) => p && { ...p, at: 1 });
const combinations = homes.flatMap((home) =>
  [undefined, true, false].flatMap((follow) =>
    [true, false].flatMap((watchCurrent) =>
      [[], [save(MIAMI)], [save(BOSTON)], [save(MIAMI), save(TAMPA)], [save(BOSTON), save(MIAMI)], [save(MIAMI), ...MORE]].flatMap((saved) =>
        [BOSTON, TAMPA, EXAMPLE].flatMap((shown) => [true, false].filter((w) => !w || shown === EXAMPLE).map((exampleWatched) => ({ home, follow, watchCurrent, saved, shown, exampleWatched }))),
      ),
    ),
  ),
);

describe("the sentence names exactly what is watched", () => {
  it.each(combinations)("own $home.name, screen too $follow, switch $watchCurrent, saved $saved.length, at $shown.name $exampleWatched", ({ home, follow, watchCurrent, saved, shown, exampleWatched }) => {
    const settings: AlertSettings = { enabled: true, level: "warnings", watchCurrent };
    const mine: Mine = { home, follow };
    const w = { shown, example: shown === EXAMPLE, exampleWatched, settings, mine, saved };
    const said = warnedFor(w);
    const watched = watchedPlaces({ settings, places: placesFor({ ...w, rules: [] }).places });
    // What it says, as places: those named or counted, and the one on the screen if it says so.
    const means = [...said.fixed, ...(said.screen && !(w.example && !exampleWatched) ? [shown] : [])];
    for (const p of watched) expect(means.some((m) => isSameSpot(m, p)), `${p.name} is watched, and not said`).toBe(true);
    for (const m of means) expect(watched.some((p) => isSameSpot(m, p)), `${m.name} is said, and not watched`).toBe(true);
    const text = warnedText(said, en);
    if (!means.length && !said.screen) return expect(text).toBeNull();
    // By name, or by a number that is right.
    const number = Number(/(\d+) saved places/.exec(text!)?.[1] ?? 0);
    expect(said.fixed.filter((p) => text!.includes(p.name)).length + number).toBe(said.fixed.length);
    expect(/town on the screen/.test(text!)).toBe(said.screen);
    expect(warnedText(said, es)).not.toMatch(/Warnings|saved|screen/);
  });
});

it("reads as a sentence", () => {
  const say = (mine: Mine, saved: SavedPlace[], watchCurrent = true) => warnedText(warnedFor({ shown: TAMPA, example: false, exampleWatched: false, settings: { enabled: true, level: "warnings", watchCurrent }, mine, saved }), en);
  const home = { ...BOSTON, at: 1 };
  expect(say({ home, follow: true }, [])).toBe("Warnings come for Boston, MA wherever you look, and for the town on the screen.");
  expect(say({ home, follow: false }, [save(MIAMI)])).toBe("Warnings come for Boston, MA and Miami, FL wherever you look.");
  expect(say({ home, follow: true }, [save(MIAMI), MORE[0]!])).toBe("Warnings come for Boston, MA and 2 saved places wherever you look, and for the town on the screen.");
  expect(say({}, [], true)).toBe("Warnings come for the town on the screen.");
  expect(say({ home }, [save(MIAMI), save(TAMPA), MORE[0]!], false)).toBe("Warnings come for 3 saved places wherever you look.");
  expect(say({ home }, [], false)).toBeNull();
});

it("leaves out a place where no notifications come, and says nothing when nobody is left", () => {
  const PARIS = place("Paris, France", 49);
  const say = (mine: Mine, saved: SavedPlace[], shown = TAMPA) =>
    warnedText(warnedFor({ shown, example: false, exampleWatched: false, settings: { enabled: true, level: "warnings", watchCurrent: true }, mine, saved }, (p) => p.lat === PARIS.lat), en);
  const home = { ...BOSTON, at: 1 };
  expect(say({ home, follow: false }, [save(PARIS)])).toBe("Warnings come for Boston, MA wherever you look.");
  expect(say({ home, follow: false }, [save(PARIS), save(MIAMI), MORE[0]!])).toBe("Warnings come for Boston, MA and 2 saved places wherever you look.");
  // The town on the screen counts, but none come for this one.
  expect(say({ home, follow: true }, [], PARIS)).toBe("Warnings come for Boston, MA wherever you look.");
  expect(say({ home, follow: true }, [])).toMatch(/and for the town on the screen\.$/);
  // On a trip there with "My location" as one's own.
  const trip = { ...PARIS, name: "My location", source: "gps", at: 1 };
  expect(say({ home: trip, follow: false }, [save(MIAMI)])).toBe("Warnings come for Miami, FL wherever you look.");
  expect(say({ home: trip, follow: false }, [save(MIAMI), save(TAMPA), MORE[0]!])).toBe("Warnings come for 3 saved places wherever you look.");
  expect(say({ home: trip, follow: false }, [])).toBeNull();
  expect(say({}, [save(PARIS)], PARIS)).toBeNull();
});

it("knows when \"Notify me\" is on for nothing", () => {
  const rule = { enabled: true } as AlertRule;
  const nothing = (settings: Partial<AlertSettings>, watched: SavedPlace[] = [], rules: AlertRule[] = []) => watchesNothing({ settings: { enabled: true, level: "warnings", watchCurrent: false, ...settings }, watched, rules });
  expect(nothing({})).toBe(true);
  expect(nothing({ enabled: false })).toBe(false);
  expect(nothing({}, [save(MIAMI)])).toBe(false);
  // Custom alerts come for places of their own, while they're on.
  expect(nothing({}, [], [rule])).toBe(false);
  expect(nothing({ custom: false }, [], [rule])).toBe(true);
  expect(nothing({}, [], [{ ...rule, enabled: false }])).toBe(true);
});
