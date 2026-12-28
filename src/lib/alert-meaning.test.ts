import { expect, it } from "vitest";
import "./i18n/all";
import { alertMeaning } from "./alert-meaning";
import { HAZARD_COLORS } from "./alerts";
import { loadRivers } from "./flood-part";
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
  for (const event of ["Special Weather Statement", "Flood Statement", "Air Quality Alert", "Civil Danger Warning", "Mesoscale Discussion", "Tsunami Advisory", "Extreme Fire Danger"]) expect(says(event)).toBeNull();
});

it("says nothing of a fire that isn't there, and doesn't take ice or fog for frost", () => {
  expect(says("Red Flag Warning")).toBe("Fires would spread fast now or soon");
  expect(says("Red Flag Warning", en, "2026-12-25T06:00:00Z")).toBe("Fires would spread fast at that time");
  expect(says("Fire Weather Watch")).toBe("Fires could spread fast at that time");
  expect(says("Freezing Fog Advisory")).toBe("Dense fog, less serious than a warning");
  expect(says("Heavy Freezing Spray Warning")).toBe("Ice on boats now or soon");
  expect(says("Hurricane Warning")).toBe("A hurricane is here or expected");
});

it("leaves other countries' warnings alone: they're named by other rules", () => {
  for (const [event, source] of [["Flash Freeze Warning", "eccc"], ["Severe Thunderstorm Pre-Warning (DWD)", "dwd"], ["Severe Thunderstorm Watch", "eccc"]] as const) expect(alertMeaning({ event, source, onset: undefined }, NOW, en)).toBeNull();
});

it("never says of a watch that it's happening, and has every word in Spanish", () => {
  for (const event of Object.keys(HAZARD_COLORS)) {
    const [a, b] = [says(event), says(event, es)];
    if (!a) continue;
    if (/Watch/.test(event)) expect(a).toMatch(/is possible$|could/);
    expect(b!.normalize("NFD").replace(/\p{M}/gu, "")).not.toMatch(/\b(now|soon|possible|expected|serious|dangerous|strong|heavy|water|boats|freeze|fires?|an?)\b(?! a)/i);
  }
});

it("gives a Special Weather Statement its office's own headline, and nothing where that only says who sent it", async () => {
  const a = { event: "Special Weather Statement", headline: "PATCHY BLACK ICE THIS MORNING", description: "Roads remain wet.", areaDesc: "Rabun" };
  expect(alertMeaning(a, NOW, en)).toBeNull();
  await loadRivers();
  expect(alertMeaning(a, NOW, en)).toBe("Patchy black ice this morning");
  expect(alertMeaning(a, NOW, es)).toBe("En inglés: Patchy black ice this morning");
  expect(alertMeaning({ ...a, headline: "Special Weather Statement issued December 25 at 4:06AM EST by NWS Greenville-Spartanburg SC" }, NOW, en)).toBeNull();
  expect(alertMeaning({ ...a, source: "eccc" }, NOW, en)).toBeNull();
});
