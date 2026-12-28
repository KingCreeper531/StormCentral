import { describe, expect, it } from "vitest";
import { firstPlace } from "./first-place";
import "./i18n/all";
import { translator } from "./i18n/core";

const AT = {
  saipan: { lat: 15.18, lon: 145.75 }, guam: { lat: 13.47, lon: 144.75 }, tinian: { lat: 14.97, lon: 145.63 }, stThomas: { lat: 18.34, lon: -64.93 }, culebra: { lat: 18.3, lon: -65.3 }, stCroix: { lat: 17.75, lon: -64.7 },
  sanJuan: { lat: 18.47, lon: -66.11 }, lihue: { lat: 21.98, lon: -159.37 }, hilo: { lat: 19.72, lon: -155.09 }, kahului: { lat: 20.89, lon: -156.47 }, norman: { lat: 35.22, lon: -97.44 },
};
const at = (where: keyof typeof AT, areaDesc: string, states: string[], lang: "en" | "es" = "en") => firstPlace({ areaDesc, states }, AT[where], translator(lang));
// As they stood in the weather service's list on December 25, 2026.
const MARIANAS = "Guam; Rota; Tinian; Saipan";
const VIRGIN = "Culebra; St.Thomas...St. John.. and Adjacent Islands";
const HAWAII = "Olomana; Kahoolawe; Maui Leeward West; Kona; Kohala; Kauai East; Kauai South; East Honolulu";

describe("where a warning is, on a small card", () => {
  it("names the place's own island among several", () => {
    expect(at("saipan", MARIANAS, ["GU", "MP"])).toBe("Saipan, MP");
    expect(at("tinian", MARIANAS, ["GU", "MP"])).toBe("Tinian, MP");
    expect(at("guam", MARIANAS, ["GU", "MP"])).toBe("Guam, GU");
    expect(at("stThomas", VIRGIN, ["PR", "VI"])).toBe("St. Thomas, St. John and nearby islands, VI");
    expect(at("culebra", VIRGIN, ["PR", "VI"])).toBe("Culebra, PR");
    expect(at("lihue", HAWAII, ["HI"])).toBe("Kauai East, HI");
    expect(at("hilo", HAWAII, ["HI"])).toBe("Kona, HI");
    expect(at("kahului", HAWAII, ["HI"])).toBe("Maui Leeward West, HI");
  });
  it("names them together when the place's own isn't among them, never another alone", () => {
    expect(at("saipan", "Guam; Rota", ["GU", "MP"])).toBe("Mariana Islands");
    expect(at("stCroix", VIRGIN, ["PR", "VI"])).toBe("Puerto Rico, U.S. Virgin Islands");
    expect(at("stCroix", VIRGIN, ["PR", "VI"], "es")).toBe("Puerto Rico, Islas Vírgenes de EE. UU.");
    expect(at("hilo", "Kauai Southwest; Waianae Coast", ["HI"])).toBe("Hawaii");
    expect(at("sanJuan", "San Juan and Vicinity; Northeast", ["PR"])).toBe("Puerto Rico");
  });
  it("names the part of an island that is called after the place", () => {
    const parts = { areaDesc: "Northeast; San Juan and Vicinity; Mayaguez and Vicinity", states: ["PR"] };
    expect(firstPlace(parts, { ...AT.sanJuan, name: "San Juan, PR" }, translator("en"))).toBe("San Juan and Vicinity, PR");
    expect(firstPlace(parts, { ...AT.sanJuan, name: "Fajardo, PR" }, translator("en"))).toBe("Puerto Rico");
  });
  it("is the first county or zone anywhere else, and the one there is", () => {
    expect(at("norman", "Johnston; Bryan", ["OK"])).toBe("Johnston, OK");
    expect(firstPlace({ areaDesc: "Okaloosa, FL; Santa Rosa, FL" }, AT.norman, translator("en"))).toBe("Okaloosa, FL");
    expect(at("stThomas", "St Croix", ["VI"])).toBe("St. Croix, VI");
  });
});
