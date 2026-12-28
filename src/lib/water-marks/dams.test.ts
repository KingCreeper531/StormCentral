import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import "@/lib/i18n/all";
import { translator } from "../i18n/core";
import { type Dam, damName, damsToMark, speaksOfDam } from "./dams";
import { DAMS_FILE } from "./dams-file";

describe("whether a warning speaks of a dam in trouble (texts of the weather service, 2017 to 2026)", () => {
  it.each([
    "* At 1032 PM EDT, failure of Edenville dam is ongoing with\nuncontrolled flow.",
    "* At 419 PM PST, Dam operators reported A hazardous situation is\ndeveloping with the Oroville Dam auxiliary spillway.",
    "* At 210 PM AST, dam operators reported the Guajataca Dam is failing",
    "* At 420 PM CDT, water continues to erode one bank of the Rapidan\nDam causing the Blue Earth River to bypass the dam uncontrolled.",
    "* At 454 PM EDT, emergency management reported flash flooding in\nCarter County. High flow of water from Watauga Dam will continue.",
    "* WHAT...Flooding caused by upstream dam release is occurring.",
    "HAZARD...Life threatening flash flooding due to a partial breach of Hilliards Pond dam.",
  ])("yes: %s", (text) => expect(speaksOfDam(`Flash Flood Warning\n\n${text}\n\nTurn around, don't drown.`)).toBe(true));
  it.each([
    "For the Connecticut River...including Montague, Northampton, Holyoke Dam, Holyoke, Springfield, Thompsonville, Hartford...",
    "* WHERE...Pequannock River below Macopin Dam.",
    "* IMPACTS...At 7.0 feet, Flood stage. The park above Falls Village Dam begins to flood, and water reaches the fields.",
    "* IMPACTS...At 683.0 feet, Lock and Dam 3 may end operations.",
    "- Some locations that will experience flooding include...\nAndrews, Murphy, Hiawasse Dam, Hayesville.",
    "Flash flooding is ongoing. Be aware of road failures.",
  ])("no, only a place's name: %s", (text) => expect(speaksOfDam(`Flood Warning\n\n${text}\n\nTurn around, don't drown.`)).toBe(false));
});

const dam = (name: string, lon: number, river = "Salt River", near = false): Dam => ({ name, lon, lat: 33.56, river, near });
const square = { type: "Polygon" as const, coordinates: [[[-111.6, 33.5], [-111.5, 33.5], [-111.5, 33.6], [-111.6, 33.6], [-111.6, 33.5]]] };
const VIEW = { west: -112, south: 33, east: -111, north: 34 };
describe("which dams are marked", () => {
  const all = [dam("Stewart Mountain Dam", -111.54), dam("Saddleback", -111.55), dam("Just Above Dam", -111.48), dam("Far Dam", -111.2)];
  const names = (text: string) => damsToMark(all, [{ geometry: square, text }], VIEW).map((d) => `${d.name}${d.named ? "!" : ""}`);
  it("only the one the warning names", () => expect(names("releasing approximately 6500 cfs from Stewart Mountain Dam.")).toEqual(["Stewart Mountain Dam!"]));
  it("else those in the area and right beside it", () => expect(names("Flooding caused by upstream dam release is occurring.")).toEqual(["Stewart Mountain Dam", "Saddleback", "Just Above Dam"]));
  it("none without an outline or a warning", () => {
    expect(damsToMark(all, [], VIEW)).toEqual([]);
    expect(damsToMark(all, [{ geometry: null, text: "dam failure" }], VIEW)).toEqual([]);
  });
});

it("a dam's name with its river, as far as they're known", () => {
  const t = translator("en");
  expect(damName(dam("Stewart Mountain Dam", 0), t)).toBe("Stewart Mountain Dam, on Salt River");
  expect(damName(dam("Allen", 0, "Kelsey Cr", true), t)).toBe("Allen (dam), near Kelsey Cr");
  expect(damName(dam("Lake Lynn Dam", 0, ""), t)).toBe("Lake Lynn Dam");
  expect(damName(dam("Oroville", 0, "Feather River"), translator("es"))).toBe("Oroville (presa), en Feather River");
});

it("the list has names, rivers and places, and never how a dam was graded", () => {
  const rows = JSON.parse(readFileSync(`public${DAMS_FILE}`, "utf8")) as [number, number, string, string][];
  expect(rows.length).toBeGreaterThan(15_000);
  for (const r of rows) {
    expect(r).toHaveLength(4);
    expect(r[2]).not.toMatch(/^(poor|fair|unsatisfactory|satisfactory|not rated)$/i);
  }
  expect(rows.find((r) => r[2] === "Edenville Dam")).toEqual([-84.3883, 43.8167, "Edenville Dam", "Tittabawassee River"]);
});
