import { expect, it } from "vitest";
import { flowing } from "./alert-flowing";

const words = (s: string) => s.split(/\s+/).filter(Boolean);

it("puts a paragraph's lines together, and changes no word", () => {
  const text = `* WHAT...Flooding caused by excessive rainfall continues to be
possible.

* WHERE...Portions of southern Connecticut, including the following
areas, Northern Fairfield, Northern Middlesex, Northern New Haven,
and Northern New London.
* WHEN...Through Friday morning.`;
  const flat = flowing(text);
  expect(words(flat)).toEqual(words(text));
  expect(flat.split("\n")).toEqual([
    "* WHAT...Flooding caused by excessive rainfall continues to be possible.",
    "",
    "* WHERE...Portions of southern Connecticut, including the following areas, Northern Fairfield, Northern Middlesex, Northern New Haven, and Northern New London.",
    "* WHEN...Through Friday morning.",
  ]);
});

it("leaves breaks that are meant: a short line, a list, a table, a new heading, a line set in", () => {
  for (const text of [
    "The following rivers are affected:\nPawcatuck River\nShetucket River",
    "At 734 PM EST emergency management reported flash flooding near the river.\n- Up to three inches of rain have fallen in this area.",
    "HAZARD...Golf ball size hail and wind gusts of up to seventy miles an hour.\nSOURCE...Radar indicated.",
    "Location        Stage        Flood stage        Forecast crest      Time\nWesterly        6.1          7.0                7.9                 Fri 8 AM",
    "This is a line that is just about as long as the offices ever make them.\n      Set in on purpose",
  ])
    expect(flowing(text)).toBe(text);
});

it("joins a word the office parted at its hyphen, but not a span of numbers", () => {
  expect(flowing("Large breaking waves of ten to fifteen feet will bring life-\nthreatening conditions.")).toBe("Large breaking waves of ten to fifteen feet will bring life-threatening conditions.");
  expect(flowing("Snow drifts on the highest roads of all are expected to be three-\nto four-foot deep.")).toContain("three- to four-foot");
});
