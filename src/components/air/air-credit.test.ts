import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { beforeEach, expect, it } from "vitest";
import type { AirNow } from "@/hooks/use-measured-air";
import { measuredAir, type AirStation } from "@/lib/science/measured-air";
import { useAppStore } from "@/store/app-store";
import { AirCredit } from "./air-credit";

const FROM = Date.UTC(2026, 11, 24, 8) / 1000;
const station = (name: string, km: number, aqi: number, agency = "Oklahoma DEQ"): AirStation => ({ id: name, name, agency, lat: 0, lon: 0, km, values: { pm25: { aqi, from: FROM } } });
const text = (air: Partial<AirNow>) =>
  renderToString(createElement(AirCredit, { zone: "America/Chicago", air: { aqi: null, measured: null, fine: null, model: 31, none: null, ...air } })).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/[\s\u202f\u00a0]+/g, " ");
const by = (...s: AirStation[]) => measuredAir(s, (FROM + 7200) * 1000);
beforeEach(() => void useAppStore.setState({ hydrated: true }));

it("says where, when, what and whose, and that it's preliminary", () => {
  const said = text({ measured: by(station("Moore", 11.7, 9)) });
  expect(said).toMatch(/Measured 7 mi away at Moore, 2 to 3 AM( CST)?, the newest there is\. Highest of what is measured nearby: fine particles \(PM2\.5\)\./);
  expect(said).toContain("Preliminary data from Oklahoma DEQ and EPA AirNow");
  expect(said).not.toContain("The computer model says");
});
it("names the agency of every station it shows, once, and says when the model is far off", () => {
  const said = text({ measured: by(station("A", 2, 160), station("B", 3, 80, "County"), station("C", 5, 90)) });
  expect(said).toContain("2 more stations nearby");
  expect(said).toContain("Preliminary data from Oklahoma DEQ, County and EPA AirNow");
  expect(said).toContain("The computer model says 31 for now");
});
it("calls a model a model, and says that no station is near only when that was asked", () => {
  expect(text({ none: "stations" })).toContain("From a computer model. AirNow has no station within 25 mi.");
  expect(text({ none: "fine" })).toContain("From a computer model. AirNow has no station for fine particles within 25 mi.");
  expect(text({})).not.toContain("station");
});
