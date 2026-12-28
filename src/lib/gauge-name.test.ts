import { expect, it } from "vitest";
import { WATER_GAUGES } from "./feeds/water-gauges-data";
import { gaugeName } from "./gauge-name";

it.each([
  ["Teton River above Teton River abv Hwy 221 bridge", "Teton River above Hwy 221 bridge"],
  ["Bluestone River at Bluestone River at Pipestem", "Bluestone River at Pipestem"],
  ["Red Rock River above Red Rock Rvr abv Clark Canyon Resvr nr Dillon", "Red Rock River above Clark Canyon Reservoir near Dillon"],
  ["Stevens Creek  Stevens Creek Reservoir", "Stevens Creek Reservoir"],
  ["Guadalupe River  Lake Ranch", "Guadalupe River, Lake Ranch"],
  ["Mobile River at MOBILE RIVER AT BUCKS", "Mobile River at Bucks"],
  ["McCloud River above Above Shasta Lake", "McCloud River above Shasta Lake"],
  ["Smith River (MT) near near Ft Logan", "Smith River near Ft Logan"],
  ["MID FORK WILLAMETTE R BELOW HILLS CREEK DAM NEAR OAKRIDGE", "Middle Fork Willamette River below Hills Creek Dam near Oakridge"],
  ["Coddle Creek at SR 1612 NR DAVIDSON", "Coddle Creek at SR 1612 near Davidson"],
  ["RED RUN NEAR OWINGS MILLS, MD", "Red Run near Owings Mills, MD"],
  ["N. Fork Gualala River above S. Fork Gualala NR Gualala", "North Fork Gualala River above South Fork Gualala near Gualala"],
  ["Cucamonga Channel @ 4th St.", "Cucamonga Channel at 4th St."],
  ["Rainbow River above Dunnellon (in NAVD88)", "Rainbow River above Dunnellon"],
  ["Green River (WY-UT-CO) at GREEN RIVER", "Green River at Green River"],
  ["Des Moines River at Chillicothe Chillicothe Rd--IFC", "Des Moines River at Chillicothe Rd"],
  ["Tualatin River below Lee Falls nr Gaston 6WNW", "Tualatin River below Lee Falls 6 miles WNW of Gaston"],
  ["Russian River near Leggett 1NW", "Russian River 1 mile NW of Leggett"],
])("%s", (raw, name) => {
  expect(gaugeName(raw)).toBe(name);
  expect(gaugeName(name)).toBe(name);
});

it.each(["Hood River near Hood River", "Wise River at Wise River", "Mill Creek near Walla Walla", "Milk River AB", "Medina River at San Antonio US 281S", "Wolf Creek near Gage", "Culebra Creek at GCSNA near Helotes", "St. Mary's River at Macclenny", "Buffalo River near Glyndon (CSAH19)", "Passaic River at Pine Brook", "Bear Creek at Bear Creek Reservoir"])("stays: %s", (name) => expect(gaugeName(name)).toBe(name));
it("nothing is nothing", () => expect(gaugeName("  ")).toBe(""));

it("the water gauges that come with the app have clean names", () => {
  for (const row of Object.values(WATER_GAUGES).join("|").split("|")) {
    const name = row.slice(row.indexOf(" ") + 1);
    expect(name).not.toMatch(/ @ |\b(nr|abv|blw|blo)\b|^(.+?) (at|near|above|below) \2 (at|near|above|below) |\d(Ese|Nne|Sse|Wsw|Wnw)\b/);
    expect(name.length).toBeGreaterThan(2);
  }
});
