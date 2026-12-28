import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { packZonesOf, partsOf, setParts, type PackZones } from "@/lib/zones/parts";
import { useFullAlert } from "./use-full-alert";

let data: object;
vi.mock("@/hooks/later-queries", () => ({ useAlertText: () => ({ data, isFetching: false, isError: false }) }));

it("knows an alert's zones also once its text is here: whether a place is in it goes by those", () => {
  const given = { id: "a", event: "Wind Advisory", source: "nws", lean: true, tags: [], geometry: null } as unknown as WeatherAlert;
  const pack = {} as PackZones;
  setParts(given, { build: "x", zones: [7], rest: null }, pack);
  for (data of [{ text: "Gusts up to 50 mph." }, { alert: { ...given, description: "Gusts up to 50 mph." } }]) {
    let got: WeatherAlert | undefined;
    const Reads = () => ((got = useFullAlert(given).alert), null);
    renderToString(createElement(Reads));
    expect(got!.description).toBe("Gusts up to 50 mph.");
    expect(partsOf(got!)?.zones).toEqual([7]);
    expect(packZonesOf(got!)).toBe(pack);
  }
});
