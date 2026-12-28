import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { WeatherAlert } from "./api/types";
import "./i18n/all";
import { translator } from "./i18n/core";
import { ES } from "./i18n/es";
import { EVENTS } from "./i18n/es/events";
import { OWN_ADVICE, ownLine, ownWords } from "./own-advice";
import { ADVICE } from "./warning-advice";

const [en, es] = [translator("en"), translator("es")];
const alert = (event: string, tags: string[] = [], source?: "eccc") => ({ event, tags, source, category: undefined, instruction: "Take shelter now.", sender: "NWS" }) as unknown as WeatherAlert;

describe("what to do, in the reader's own words", () => {
  it("is there for every warning, watch and advisory of the weather, and not in English", () => {
    const none = Object.keys(EVENTS).filter((e) => /(Warning|Watch|Advisory|Emergency)$/.test(e) && !ownLine(alert(e), es));
    // Of these there is no advice for everybody, or the text has to say it.
    expect(none).toEqual(["Volcano Warning", "Earthquake Warning", "Ashfall Warning", "Ashfall Advisory", "Hard Freeze Warning", "Local Area Emergency", "Child Abduction Emergency", "Low Water Advisory", "Air Stagnation Advisory", "Freeze Warning", "Frost Advisory"]);
    expect(ownLine(alert("Tornado Warning"), en)).toBe("");
    expect(ownLine(alert("Tornado Warning", [], "eccc"), es)).toBe("");
  });

  it("is in Spanish, and says the most urgent things first", () => {
    for (const [, key] of OWN_ADVICE) expect(ES[key], key).toBeTruthy();
    const line = (e: string, tags: string[] = []) => ownLine(alert(e, tags), es);
    expect(line("Tornado Warning")).toBe("Refúgiate ahora.");
    expect(line("Flash Flood Warning")).toBe("Ve a un terreno más alto ahora.");
    expect(line("Hurricane Warning")).toBe("Evacúa ahora si te lo indican.");
    expect(line("Hurricane Force Wind Warning")).toMatch(/puerto/);
    expect(line("Tornado Watch")).toBe("Mantente al tanto y prepárate para actuar si se emite un aviso.");
    // As the page's own first words for each.
    for (const [e, kind] of [["Tornado Warning", "tornado"], ["Severe Thunderstorm Warning", "thunderstorm"], ["Snow Squall Warning", "squall"], ["Storm Surge Warning", "surge"], ["Evacuation Immediate", "official"], ["Tsunami Warning", "tsunami"], ["Flood Warning", "flood"], ["Special Marine Warning", "marine"]] as const) expect(line(e), e).toBe(`${es(ADVICE[kind].action)}.`);
  });

  it("sends nobody to a basement where it floods", () => {
    expect(ownWords(alert("Tornado Warning"), false, es)).toMatch(/^Refúgiate ahora\. Ve a un sótano/);
    expect(ownWords(alert("Tornado Warning"), true, es)).toMatch(/no en un sótano que pueda inundarse/);
    expect(ownWords(alert("Tornado Warning"), true, en)).toBe("");
  });

  it("is the same on Android", () => {
    const java = readFileSync("android/app/src/main/java/io/github/kingcreeper531/stormcentral/OwnAdvice.java", "utf8");
    expect([...java.matchAll(/\{"([^"]+)", "([^"]+)"\}/g)].map((m) => [m[1], m[2]])).toEqual(OWN_ADVICE.map(([is, key]) => [is.source, ES[key]]));
  });
});
