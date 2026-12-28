import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import "./i18n/all";
import { alertMeaning } from "./alert-meaning";
import { baseRank } from "./alerts";
import { translator } from "./i18n/core";
import { eventName } from "./i18n/nws-events";
import { warningKind } from "./warning-advice";

it("a typhoon, a hurricane's name at Guam and Saipan, counts as one everywhere", () => {
  expect(baseRank("Typhoon Warning")).toBe(baseRank("Hurricane Warning"));
  expect(baseRank("Typhoon Watch")).toBe(baseRank("Hurricane Watch"));
  expect(warningKind({ event: "Typhoon Warning", tags: [] } as never)).toBe(warningKind({ event: "Hurricane Warning", tags: [] } as never));
  const says = (lang: "en" | "es") => alertMeaning({ event: "Typhoon Watch" }, 0, translator(lang));
  expect([says("en"), says("es")]).toEqual(["A typhoon is possible", expect.stringMatching(/tifón/)]);
  expect(eventName("es", "Typhoon Warning")).toBe("Aviso de tifón");
});

it("every warning and flood the weather service names has a Spanish name", () => {
  const java = readFileSync("android/app/src/main/java/io/github/kingcreeper531/stormcentral/AlertReader.java", "utf8");
  const names = [...java.slice(java.indexOf("NAMES = {"), java.indexOf("};")).matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
  expect(names.length).toBeGreaterThan(100);
  expect(names.filter((n) => /Warning|Watch|Flood|Local Statement/.test(n) && eventName("es", n) === n)).toEqual([]);
});
