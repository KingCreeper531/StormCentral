import { expect, it } from "vitest";
import "./i18n/all";
import { alertMeaning } from "./alert-meaning";
import { HAZARD_COLORS } from "./alerts";
import { translator } from "./i18n/core";

const NOW = Date.parse("2026-12-24T18:00:00Z");
const [en, es] = [translator("en"), translator("es")];
const says = (event: string, t = en, onset?: string) => alertMeaning({ event, onset }, NOW, t);

it("tells a watch, a warning and an advisory apart", () => {
  expect(says("Flood Watch")).toBe("Flooding is possible");
  expect(says("Flood Warning")).toBe("Flooding now or soon");
  expect(says("Flood Advisory")).toBe("Flooding, less serious than a warning");
  expect(says("Winter Storm Warning", en, "2026-12-25T06:00:00Z")).toBe("Heavy snow or ice is expected");
  expect(says("Flood Watch", es)).toBe("Puede haber inundación");
  expect(says("Flood Warning", es)).toBe("Inundación ahora o pronto");
  expect(says("Tornado Watch", es)).toBe("Puede haber un tornado");
});

it("says nothing where the name doesn't say what it's about", () => {
  for (const event of ["Special Weather Statement", "Flood Statement", "Air Quality Alert", "Civil Danger Warning", "Mesoscale Discussion"]) expect(says(event)).toBeNull();
});

it("never says of a watch that it's happening, and has every word in Spanish", () => {
  for (const event of Object.keys(HAZARD_COLORS)) {
    const [a, b] = [says(event), says(event, es)];
    if (!a) continue;
    if (/Watch/.test(event)) expect(a).toMatch(/is possible$/);
    expect(b).not.toMatch(/\b(now|soon|possible|expected|serious|dangerous|strong|heavy|an?)\b(?! a)/i);
  }
});
