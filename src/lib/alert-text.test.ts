import { expect, it } from "vitest";
import { productLink } from "@/components/radar/use-full-alert";
import type { WeatherAlert } from "./api/types";
import { motionFromText } from "./pro/storm-tools";
import { withoutCodes } from "./alert-text";
import { firstWords } from "./alert-first-words";

/** Mayfield, December 10, 2021 (shortened). */
const TORNADO = `377 
WFUS53 KPAH 110326
TORPAH
KYC083-110415-
/O.NEW.KPAH.TO.W.0038.211211T0326Z-211211T0415Z/

BULLETIN - EAS ACTIVATION REQUESTED
Tornado Warning
National Weather Service Paducah KY
926 PM CST Fri Dec 10 2021

...TORNADO EMERGENCY FOR Mayfield...

* Until 1015 PM CST.

&&

LAT...LON 3667 8869 3672 8875 3679 8865 3672 8857
TIME...MOT...LOC 0325Z 240DEG 52KT 3672 8868 

TORNADO...OBSERVED
MAX HAIL SIZE...2.50 IN

$$

PS`;

/** Mount Holly, September 1, 2021 (shortened): a flood's second code, and corners over several lines. */
const FLOOD = `899 
WGUS51 KPHI 020020
FFWPHI
NYC005-047-061-081-085-
NJC003-013-020215-
/O.EXT.KPHI.FF.W.0069.000000T0000Z-210902T0215Z/
/00000.0.ER.000000T0000Z.000000T0000Z.000000T0000Z.OO/

BULLETIN - EAS ACTIVATION REQUESTED
Flash Flood Warning
820 PM EDT Wed Sep 1 2021

* At 820 PM EDT, emergency management reported heavy rain.

&&

LAT...LON 4030 7565 4040 7557 4044 7554 4044 7553
      4022 7516 4003 7537 3994 7550 3993 7553
      3992 7554 3992 7555

FLASH FLOOD...OBSERVED

$$

NC`;

/** One update in two parts: over for one county, going on for the next. */
const TWO_PARTS = `140 
WWUS54 KLZK 110321
SVSLZK

ARC071-110331-
/O.CAN.KLZK.TO.W.0283.000000T0000Z-211211T0345Z/
920 PM CST Fri Dec 10 2021

...THE TORNADO WARNING FOR LOGAN COUNTY IS CANCELLED...

$$

ARC083-110345-
/O.CON.KLZK.TO.W.0283.000000T0000Z-211211T0345Z/
920 PM CST Fri Dec 10 2021

...A TORNADO WARNING REMAINS IN EFFECT FOR JOHNSON COUNTY...

$$

46`;

it("takes the lines for machines out of a bulletin and keeps every line in words", () => {
  expect(withoutCodes(TORNADO)).toBe(`BULLETIN - EAS ACTIVATION REQUESTED
Tornado Warning
National Weather Service Paducah KY
926 PM CST Fri Dec 10 2021

...TORNADO EMERGENCY FOR Mayfield...

* Until 1015 PM CST.

TORNADO...OBSERVED
MAX HAIL SIZE...2.50 IN`);
  expect(withoutCodes(FLOOD.replace(/\n/g, "\r\n"))).toBe(`BULLETIN - EAS ACTIVATION REQUESTED
Flash Flood Warning
820 PM EDT Wed Sep 1 2021

* At 820 PM EDT, emergency management reported heavy rain.

FLASH FLOOD...OBSERVED`);
});

it("leaves a live warning's text as it came", () => {
  const live = "At 1017 PM EST, a severe thunderstorm was located near Tifton.\n\nHAZARD...60 mph wind gusts.\n\n\nLocations impacted include...\nTifton, Omega\n2021 people\nI-75";
  expect(withoutCodes(live)).toBe(live);
  expect(firstWords(live)).toBe(live);
  expect(firstWords("")).toBe("");
});

it("takes the product's name off a live warning, and nothing that looks like it farther down", () => {
  const live = "TORAKQ\n\nThe National Weather Service in Wakefield has issued a\n\n* Tornado Warning for...\nCamden County in northeastern North Carolina...\n\n* At 1252 AM EST, a severe thunderstorm was located near Belvidere.\n\nCAMDEN\n\nWinfall";
  expect(withoutCodes(live)).toBe(live.slice("TORAKQ\n\n".length));
  expect(firstWords(live)).toMatch(/^\* At 1252 AM EST/);
  expect(withoutCodes("HAZARD...Hail.\n\nSEVERE storms")).toBe("HAZARD...Hail.\n\nSEVERE storms");
});

it("begins the short text with the emergency or with what was seen", () => {
  expect(firstWords(TORNADO)).toMatch(/^\.\.\.TORNADO EMERGENCY FOR Mayfield\.\.\./);
  expect(firstWords(FLOOD)).toMatch(/^\* At 820 PM EDT, emergency management/);
});

it("doesn't begin with the part that's over while the warning goes on elsewhere", () => {
  expect(firstWords(TWO_PARTS)).toBe("...A TORNADO WARNING REMAINS IN EFFECT FOR JOHNSON COUNTY...");
  // The full text has both.
  expect(withoutCodes(TWO_PARTS)).toContain("LOGAN COUNTY IS CANCELLED");
  expect(withoutCodes(TWO_PARTS)).not.toMatch(/ARC0|\/O\.|\$\$|\b46$/);
});

it("is for showing only: the storm's motion is read from the bulletin as sent", () => {
  expect(motionFromText(TORNADO)).not.toBeNull();
});

it("leads from a past warning to its bulletin as sent, and from a live one nowhere new", () => {
  const url = "https://mesonet.agron.iastate.edu/api/1/nwstext/202112110326-KPAH-WFUS53-TORPAH";
  expect(productLink({ id: "a", url } as WeatherAlert)).toBe(url);
  expect(productLink({ id: "a", url: "https://api.weather.gov/alerts/x" } as WeatherAlert)).toBeNull();
});
