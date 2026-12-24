import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { translator } from "../i18n/core";
import "../i18n/all";
import { eventName } from "../i18n/nws-events";
import { ADVICE, BOTH_ADVICE } from "../warning-advice";
import { nightMuted, nightSilent, nightTest } from "./night-alarm";

const app = path.resolve(import.meta.dirname, "../../../android/app/src/main");
const java = (name: string) => readFileSync(path.join(app, `java/io/github/kingcreeper531/stormcentral/${name}.java`), "utf8");
const rules = java("NightRules");
const T0 = Date.UTC(2026, 4, 19, 7);

/** What a method there says in English and in Spanish: `es ? "…" : "…"`. */
const says = (method: string) => {
  const from = rules.indexOf(` static String ${method}(`);
  const body = rules.slice(from, rules.indexOf("\n    }\n", from));
  return [...body.matchAll(/\? "([^"]+)"\s+: "([^"]+)"/g)].map((m) => ({ es: m[1]!, en: m[2]! }));
};

describe("the alarm for tornado warnings", () => {
  const es = translator("es");

  it("gives the app's own advice, in both languages", () => {
    const [both, tornado, wind, flood] = says("advice");
    expect(tornado!.en).toBe(ADVICE.tornado.short);
    expect(wind!.en).toBe(ADVICE.wind.short);
    expect(flood!.en).toBe(ADVICE.flashFlood.short);
    // With a flash flood warning too: not to a basement.
    expect(both!.en).toBe(BOTH_ADVICE.tornadoLeads);
    for (const a of [both!, tornado!, wind!, flood!]) expect(es(a.en), a.en).toBe(a.es);
  });

  it("names the warnings as the app does", () => {
    const names = Object.fromEntries([...rules.matchAll(/case "([A-Z][^"]+)":\s+return "([^"]+)";/g)].map((m) => [m[1]!, m[2]!]));
    expect(Object.keys(names).sort()).toEqual(["Extreme Wind Warning", "Flash Flood Emergency", "Tornado Emergency"]);
    for (const [en, name] of Object.entries(names)) expect(name).toBe(eventName("es", en));
    expect(rules).toContain(`return "${eventName("es", "Tornado Warning")}";`);
  });

  it("has one name in the app and in Android's settings, and one for its button", () => {
    const name = says("name")[0]!;
    expect(es(name.en)).toBe(name.es);
    const awake = says("awake")[0]!;
    const page = readFileSync(path.resolve(import.meta.dirname, "../../components/alerts/night-alarm.tsx"), "utf8");
    expect(page).toContain(`label={t("${name.en}")}`);
    const text = /"(An alarm that rings[^\n]+)",/.exec(page)![1]!;
    expect(text).toContain(`“${awake.en}”`);
    expect(es(text)).toContain(`«${awake.es}»`);
  });

  it("has words, in both languages, for everything the phone can say is in the way", () => {
    const page = readFileSync(path.resolve(import.meta.dirname, "../../components/alerts/night-alarm.tsx"), "utf8");
    const known = Object.fromEntries([...page.matchAll(/^ {2}(\w+): \{ says: "([^"]+)", button: "([^"]+)" \},$/gm)].map((m) => [m[1]!, [m[2]!, m[3]!]]));
    const code = java("NightCheck");
    const sent = [...code.matchAll(/case "(\w+)":/g)].map((m) => m[1]!);
    // Those with a page of Android's settings, and the ones that go to the app's notifications or to Android's own question.
    expect(Object.keys(known).sort()).toEqual([...new Set([...sent, "notifications", "battery"])].sort());
    for (const id of Object.keys(known)) expect(`${code}${rules}`, id).toContain(`"${id}"`);
    for (const words of Object.values(known).flat()) expect(es(words), words).not.toBe(words);
  });

  it("knows what the app's own settings keep it from", () => {
    expect(nightMuted({})).toEqual([]);
    expect(nightMuted({ categories: { heat: false, tornado: true } })).toEqual([]);
    expect(nightMuted({ categories: { tornado: false, flood: false, winter: false } })).toEqual(["tornado", "flood"]);
  });

  it("tells what keeps it from ringing from what makes it quieter", () => {
    for (const p of ["silence", "unused", "offline", "restricted"] as const) for (const fast of [true, false]) expect(nightSilent(p, fast), p).toBe(true);
    for (const p of ["volumeLow", "screen", "noAlarmsLater", "quiet", "saver", "data"] as const) expect(nightSilent(p, false), p).toBe(false);
    // Without our server's messages only the regular checks are left, and those can come down to one a day.
    expect([nightSilent("battery", true), nightSilent("battery", false)]).toEqual([false, true]);
  });

  it("counts down to the test, and says when it didn't ring", () => {
    expect(nightTest(undefined, T0)).toBeNull();
    expect(nightTest({ at: T0 }, T0)).toBe(10);
    expect(nightTest({ at: T0 }, T0 + 8200)).toBe(2);
    expect(nightTest({ at: T0 }, T0 + 9800)).toBe("now");
    expect(nightTest({ at: T0 }, T0 + 24_000)).toBe("now");
    expect(nightTest({ at: T0 }, T0 + 26_000)).toBe("missed");
    expect(nightTest({ at: T0, rang: T0 + 9600 }, T0 + 26_000)).toBe("rang");
    expect(nightTest({ at: T0 }, T0 - 3_600_000)).toBeNull();
    // The phone sets it for a little less than the ten seconds it says.
    const set = Number(/TEST_IN_MS = ([\d_]+)L/.exec(java("NightAlarm"))![1]!.replaceAll("_", ""));
    expect(set).toBeGreaterThan(8000);
    expect(set).toBeLessThan(10_000);
  });

  it("brings its own sound", () => {
    expect(existsSync(path.join(app, "res/raw/night_alarm.ogg"))).toBe(true);
  });
});
