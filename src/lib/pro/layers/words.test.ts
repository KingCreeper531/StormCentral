import { describe, expect, it } from "vitest";
import "../../i18n/all";
import { translator } from "../../i18n/core";
import { ES } from "../../i18n/es";
import { openLayer } from "./compile";
import { LIMITS } from "./model";
import { READY_MADE, readyMade } from "./ready-made";
import { COLOR_WORDS, conditionText, HOW_WORDS, LINK_WORDS, loopWords, needs, NO_DATA_WORDS, NOTE_WORDS, notOffered, OP_WORDS, PROBLEM_WORDS, READ_WORDS, ruleText, SAVE_WORDS, TEXT_WORDS, WHY_WORDS } from "./words";

const en = translator("en");
const es = translator("es");
const info = (code: string) => {
  const l = openLayer(code);
  if ("mistakes" in l) throw new Error(l.mistakes.map((m) => `${code}\n${m.line}: ${m.text}`).join("\n"));
  return l.ready.info;
};

describe("what's said about layers", () => {
  it("is all there in Spanish", () => {
    const all = [
      ...Object.values(READ_WORDS).flatMap((w) => [w.name, w.about]),
      ...[HOW_WORDS, OP_WORDS, COLOR_WORDS, TEXT_WORDS, NOTE_WORDS, PROBLEM_WORDS, SAVE_WORDS, LINK_WORDS, WHY_WORDS].flatMap((w) => Object.values(w)),
      ...["{what}, either way", "{what}, change since one scan ago", "{what}, one scan ago", "Everywhere else", "A color of its own", NO_DATA_WORDS, "{what} (not enough radar data)"],
      ...[true, false].map(notOffered),
      ...["One scan of this loop couldn't be loaded.", "{n} scans of this loop couldn't be loaded.", "No new scans right now. The last one: {time}"],
      ...needs({ place: true, motion: true }),
      ...READY_MADE.flatMap((l) => [l.name, l.about, ...[...l.code.matchAll(/"([^"]+)"|^# (.+)$/gm)].map((m) => m[1] ?? m[2]!)]),
    ];
    expect(all.filter((x) => !ES[x])).toEqual([]);
    // No dashes or emoji, and the limits in it are the real ones.
    for (const x of all) for (const y of [x, ES[x]!]) expect(y).not.toMatch(/[–—]|\p{Extended_Pictographic}/u);
    expect(SAVE_WORDS.many).toContain(` ${LIMITS.layers} `);
    expect(SAVE_WORDS.long).toContain(LIMITS.code.toLocaleString("en-US"));
  });
  it("puts a condition in words", () => {
    expect(conditionText(en, { read: "rain", how: "now", op: ">", value: 55, unit: "dBZ" })).toBe("Rain and hail: over 55 dBZ");
    expect(conditionText(en, { read: "wind", how: "size", op: ">=", value: 80, unit: "kmh" })).toBe("Wind to or from the radar, either way: at least 80 km/h");
    expect(conditionText(es, { read: "rotation", how: "change", op: "<", value: -0.5, unit: "number" })).toBe("Rotación, cambio desde el barrido anterior: menos de -0.5");
  });
  it("fills the legend, whatever a rule has", () => {
    const { rules } = info('layer "x"\nlet hail = rain > 55 dBZ\nlet flood_warning = rain > 50 dBZ\ncolor pink "Hail" where hail\ncolor teal where rain > 5 dBZ and zdr < 1 dB\ncolor blue where hail or rain < 2 dBZ\ncolor lime where flood_warning\ncolor gray where true');
    expect(rules.map((r) => ruleText(en, r))).toEqual(["Hail", "Rain and hail: over 5 dBZ, How flat the drops are: under 1 dB", "hail or rain < 2 dBZ", "A color of its own", "Everywhere else"]);
  });
});

describe("a loop that something is missing from", () => {
  const clock = (time: number) => `${time} o'clock`;
  const loop = { failed: 0, listing: "ready", frames: [{ time: 1 }, { time: 2 }] };

  it("says so next to its pictures", () => {
    expect(loopWords(en, loop, clock)).toEqual([]);
    expect(loopWords(en, { ...loop, failed: 1 }, clock)).toEqual(["One scan of this loop couldn't be loaded."]);
    expect(loopWords(en, { ...loop, failed: 3, listing: "failed" }, clock)).toEqual(["3 scans of this loop couldn't be loaded.", "No new scans right now. The last one: 2 o'clock"]);
    expect(loopWords(es, { ...loop, listing: "failed" }, clock)).toEqual(["No hay barridos nuevos por ahora. El último: 2 o'clock"]);
    // Still on its way, or nothing to see at all: another message says that.
    expect(loopWords(en, { ...loop, listing: "loading" }, clock)).toEqual([]);
    expect(loopWords(en, { failed: 2, listing: "failed", frames: [] }, clock)).toEqual([]);
  });
  it("names only what's missing where layers aren't offered", () => {
    expect([notOffered(false), notOffered(true)]).toEqual(["Layers need a computer and a wide window.", "Layers need a newer browser."]);
  });
});

describe("the ready-made layers in Spanish", () => {
  it.each(readyMade(es).map((l) => [l.id, l] as const))("%s compiles, and is the same layer", (id, l) => {
    const [mine, first] = [info(l.code), info(READY_MADE.find((x) => x.id === id)!.code)];
    expect(mine.name).toBe(l.name);
    expect(mine.name).not.toBe(first.name);
    expect(mine.rules.map((r) => [r.color, r.text])).toEqual(first.rules.map((r) => [r.color, r.text]));
    expect(mine.sliders).not.toBeNull();
    for (const [i, r] of mine.rules.entries()) expect(r.color === "none" || r.label !== first.rules[i]!.label).toBe(true);
  });
  it("stays as it is in English", () => {
    expect(readyMade(en)).toEqual(READY_MADE);
  });
});
