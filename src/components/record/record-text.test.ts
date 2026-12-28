import { expect, it } from "vitest";
import { noLeads, type AirportRecord, type ForecastRecord } from "@/lib/forecast-record";
import { addWords, translator } from "@/lib/i18n/core";
import { ES, fillEs } from "@/lib/i18n/es";
import { recordLine } from "./record-text";
import { about30Text, closerText, rowText } from "./record-text-more";

addWords("es", ES, fillEs);
const [en, es] = [translator("en"), translator("es")];
const leads = (n: number, high: number) => noLeads().map((l, i) => (i ? l : { ...l, n, ours: { high, low: 0, rain: 0 }, nws: { high: 0, low: 0, rain: 0 } }));
const airport = (id: string, n: number, high: number): AirportRecord & { distanceKm: number } => ({ id, name: id, state: "NY", lat: 0, lon: 0, distanceKm: 9, worst: null, leads: leads(n, high) });
const record = (o: Partial<ForecastRecord>): ForecastRecord => ({ updated: "", since: "2026-12-26", last: null, days: 0, gaps: [], country: noLeads(), about30: { n: 0, rained: 0 }, near: [], places: 280, ...o });

it("says no share before 14 days are counted, only since when", () => {
  expect(recordLine(record({ since: null }), en, "F")).toBeNull();
  const young = record({ days: 13, near: [airport("BUF", 13, 12)], country: leads(3000, 2400) });
  expect(recordLine(young, en, "F")).toBe("We've been counting how close the forecast was since December 26");
  expect(recordLine(young, es, "F")).toBe("Contamos qué tan cerca estuvo el pronóstico desde el 26 de diciembre");
});

it("then the nearest airport's days, or the next one's where that has too few", () => {
  expect(recordLine(record({ days: 30, near: [airport("BUF", 30, 26)] }), en, "F")).toBe("Tomorrow's high was within 3° on 26 of the last 30 days near you");
  expect(recordLine(record({ days: 30, near: [airport("BUF", 9, 9), airport("ROC", 28, 20)] }), en, "F")).toBe("Tomorrow's high was within 3° on 20 of 28 counted days near you");
  // 3 °F are 1.7 °C.
  expect(recordLine(record({ days: 30, near: [airport("BUF", 30, 26)] }), es, "C")).toBe("La máxima del día siguiente estuvo a 2° o menos en 26 de los últimos 30 días cerca de ti");
  expect(recordLine(record({ days: 30, country: leads(8000, 6400) }), en, "F")).toBe("Tomorrow's high was within 3° in 80% of our forecasts across the country");
});

it("says who was closer in the same words for both", () => {
  expect(closerText({ ours: [1, 2, 3], nws: [5], same: [4, 6] }, en)).toEqual(["We were closer 1, 2, and 3 days ahead.", "The Weather Service was closer 5 days ahead.", "About the same 4 and 6 days ahead."]);
  expect(closerText({ ours: [], nws: [1], same: [] }, en)).toEqual(["The Weather Service was closer 1 day ahead."]);
  expect(closerText({ ours: [1], nws: [2, 3], same: [] }, es)).toEqual(["Estuvimos más cerca a 1 día.", "El Servicio Meteorológico estuvo más cerca a 2 y 3 días."]);
});

it("every row of a chart in words", () => {
  const l = { ...noLeads()[0]!, n: 8000, ours: { high: 6400, low: 0, rain: 0 }, nws: { high: 6000, low: 0, rain: 0 } };
  expect(rowText(l, 0, "high", en)).toBe("Tomorrow: we 80%, the Weather Service 75%, of 8,000 forecasts");
  expect(rowText({ ...l, nws: null }, 6, "high", en)).toBe("7 days ahead: we 80%, of 8,000 forecasts. The Weather Service's forecast rarely reaches that far.");
});

it("how often it rained at about 30%, once there are enough of them", () => {
  expect(about30Text({ n: 99, rained: 30 }, en)).toBeNull();
  expect(about30Text({ n: 1200, rained: 384 }, en)).toBe("When we said a chance of about 30% for tomorrow, it rained 32 of 100 times (1,200 forecasts). Right would be 30.");
  expect(about30Text({ n: 1200, rained: 384 }, es)).toContain("llovió 32 de cada 100 veces");
});
