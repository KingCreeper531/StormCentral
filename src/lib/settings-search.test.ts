import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ALERT_CATEGORIES } from "./alerting/types";
import { SETTINGS } from "./i18n/es/settings";
import * as es from "./i18n/es";
import { findSettings, SETTINGS_INDEX, SHOWN_WITH_OTHERS, type SettingFor } from "./settings-search";

const src = path.resolve(import.meta.dirname, "..");
const files = [
  ...readdirSync(path.join(src, "components/settings")).filter((f) => f.endsWith(".tsx") && f !== "settings-search.tsx").map((f) => `components/settings/${f}`),
  "components/alerts/alerts-settings.tsx",
  "components/alerts/my-place-rows.tsx",
  "components/map/map-style-controls.tsx",
  "components/map/living-now.tsx",
];
const code = files.map((f) => readFileSync(path.join(src, f), "utf8")).join("\n");

const en = (key: string) => key;
const all = new Set<SettingFor>(["android", "desktop", "signed-in", "signed-out"]);
const web = new Set<SettingFor>(["signed-out"]);
const names = (q: string, t = en, here = all) => findSettings(q, t, here).map((e) => e.label);

describe("the list of settings", () => {
  it("has every switch, row and section of the settings", () => {
    const drawn = [...code.matchAll(/<(?:Toggle|Row|Section|OptionRow|Slider)\b[^>]*?\b(?:label|title)=\{t\("([^"]+)"\)\}/gs)].map((m) => m[1]!);
    expect(drawn.length).toBeGreaterThan(35);
    const known = new Set([...SETTINGS_INDEX.flatMap((e) => [e.label, e.section]), ...SHOWN_WITH_OTHERS, "System"]);
    expect([...new Set(drawn)].filter((l) => !known.has(l))).toEqual([]);
    for (const c of ALERT_CATEGORIES) expect(known).toContain(c.label);
  });

  it("says each one in the words that stand on the page", () => {
    const categories = new Set(ALERT_CATEGORIES.map((c) => c.label));
    for (const e of SETTINGS_INDEX) for (const words of [e.label, e.behind].filter((w) => w != null)) expect(code.includes(`"${words}"`) || categories.has(words), words).toBe(true);
  });

  it("lists nothing twice", () => {
    const keys = SETTINGS_INDEX.map((e) => `${e.tab} ${e.section} ${e.label}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("searching the settings", () => {
  it("finds a setting by its name, a piece of it or another word for it", () => {
    expect(names("3d")[0]).toBe("3D terrain");
    expect(names("terrain").slice(0, 2)).toEqual(["Terrain shading", "3D terrain"]);
    expect(names("dark")).toContain("Mode");
    expect(names("celsius")).toEqual(["Temperature"]);
    expect(names("  TORNADO ")[0]).toBe("Tornado");
    expect(names("time zone")[0]).toBe("Time zone");
    expect(names("wind speed")[0]).toBe("Wind speed");
    expect(names("obs")).toEqual(["Boot into Broadcast mode", "Open Broadcast mode"]);
  });

  it("finds a whole section by its heading", () => {
    expect(names("units").length).toBeGreaterThanOrEqual(7);
    expect(names("map style").length).toBeGreaterThan(15);
  });

  it("wants every word typed, and nothing for nothing", () => {
    expect(names("road names")[0]).toBe("Road names");
    expect(names("wind zebra")).toEqual([]);
    expect(names("")).toEqual([]);
    expect(names(" - ")).toEqual([]);
  });

  it("works in Spanish, with or without accents, and with the English words too", () => {
    const dict = Object.assign({}, ...Object.values(es).filter((v) => typeof v === "object"), SETTINGS) as Record<string, string>;
    const t = (key: string) => dict[key] ?? key;
    expect(names("presion", t)[0]).toBe("Pressure");
    expect(names("presión", t)[0]).toBe("Pressure");
    expect(names("oscuro", t)).toContain("Mode");
    expect(names("time zone", t)[0]).toBe("Time zone");
  });

  it("leaves out what isn't there for this person", () => {
    expect(names("widget", en, web)).toEqual([]);
    expect(names("delete account", en, web)).toEqual(["Sign in"]);
    expect(names("delete account")[0]).toBe("Delete account");
  });
});

it("says where sounds are set to somebody who looks for them, in either language", () => {
  for (const word of ["sound", "ringtone", "volume", "sonido", "volumen"]) expect(names(word, en, web)[0], word).toBe("Sound");
});
