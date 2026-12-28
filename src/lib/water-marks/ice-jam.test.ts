import { describe, expect, it } from "vitest";
import { isOfGauge, speaksOfIceJam } from "./ice-jam";

const warning = (description: string, event = "Flood Warning") => ({ event, description, headline: null, sent: "2026-01-28T09:00:00-06:00" });
describe("whether a flood warning speaks of an ice jam (the weather service's own words)", () => {
  it.each([
    "...FLOOD WARNING FOR AN ICE JAM IN EFFECT UNTIL FURTHER NOTICE...",
    "* WHAT...Flooding caused by an ice jam continues.",
    "An ice jam is likely occurring on Swatara Creek.",
    "ICE JAMMING DOWNSTREAM OR NEAR BURLINGTON IS CAUSING RAPID CHANGES IN RIVER STAGES.",
    "- Additional Details...River stage is rapidly rising due to\nice jam.",
    "Once the ice jam breaks up, upstream river levels will quickly fall back below flood stage.",
    "The ice jam is not expected to break so flooding is forecast to continue through the weekend.",
    "Ice jam flooding has not ended.",
    "Ice jam flooding is not expected to end before Friday.",
    "Ice jam flooding is over Highway 20 near Fonda.",
  ])("yes: %s", (text) => expect(speaksOfIceJam(warning(text))).toBe(true));
  it.each([
    "* Previous historical ice jam flooding at this location have resulted in river levels of up to 11.9 feet which occurred in 2005.",
    "* IMPACTS...At 15.0 feet, There is a minor ice jam downstream of the Pemene Falls during the winter season.",
    "The ice jam has broken up and the river is falling.",
    "The ice jam has been released.",
    "There is no ice jam on the river.",
    "The flooding is not due to an ice jam.",
    "There is no sign of an ice jam.",
    "Ice jams are not expected.",
    "The threat of ice jam flooding has ended.",
    "Moderate flooding is occurring. Traffic is jammed.",
  ])("no: %s", (text) => expect(speaksOfIceJam(warning(text))).toBe(false));
  it("only a warning: a watch or an advisory isn't called one", () => {
    expect(["Flash Flood Warning", "Flood Watch", "Flood Advisory", "Winter Storm Warning"].map((event) => speaksOfIceJam(warning("Flooding due to an ice jam.", event)))).toEqual([true, false, false, false]);
  });
});

it("knows a gauge's own warning from another one's there", () => {
  const w = warning("* WHAT...Minor flooding is occurring.\n\n* WHERE...Rock River at Dixon.\n\n* WHEN...Until further notice.");
  expect(["Rock River at Dixon", "Rock River at Byron", "Little Rock River at Dixon", "Rock River near Dixon Springs"].map((g) => isOfGauge(w, g))).toEqual([true, false, false, true]);
  expect(isOfGauge(warning("Flooding."), "Rock River at Dixon")).toBe(false);
});
