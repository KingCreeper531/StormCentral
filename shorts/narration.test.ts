import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fireTiming, narration, outlookHook, readSeconds, spoken, summarySeconds } from "./narration";
import { layout, tempos } from "./voice";

describe("spoken", () => {
  it("spells out units, states, days and compass points", () => {
    expect(spoken(`Largest hail: 2.75", near Lubbock, TX.`)).toBe("Largest hail: 2.75 inches, near Lubbock, Texas.");
    expect(spoken("Largest hail: 1.75 in, near Crowell, TX.")).toBe("Largest hail: 1.75 inches, near Crowell, Texas.");
    expect(spoken("12 reports came in: 1 tornado")).toBe("12 reports came in: 1 tornado");
    expect(spoken(`Strongest gust: 1" and 80 mph`)).toBe("Strongest gust: 1 inch and 80 miles per hour");
    expect(spoken("moving NNW at 12 mph, then NE at 5 mph")).toBe("moving north-northwest at 12 miles per hour, then northeast at 5 miles per hour");
    expect(spoken("By Thu 2 PM, a 15% chance")).toBe("By Thursday 2 PM, a 15 percent chance");
  });

  it("reads the signs in SPC's summaries as the words they stand for", () => {
    expect(spoken("severe/damaging winds from the southern/central Plains into the Ozarks")).toBe("severe and damaging winds from the southern and central Plains into the Ozarks");
    expect(spoken("a potential for 60-80 mph winds")).toBe("a potential for 60 to 80 miles per hour winds");
    expect(spoken("Lines and/or clusters into AL/GA")).toBe("Lines or clusters into Alabama and Georgia");
    // Not every dash is a range.
    expect(spoken("the Mid-Atlantic, tornadoes (EF-3+), an EF-4 with 2.5-inch hail")).toBe("the Mid-Atlantic, tornadoes (EF-3+), an EF-4 with 2.5-inch hail");
  });
});

describe("narration", () => {
  it("reads the recap from the page's data, in scene order", () => {
    const cues = narration({
      template: "recap.html",
      data: {
        date: "Tuesday, October 13",
        counts: { tornado: 1, wind: 12, hail: 3 },
        highlights: [
          { label: "Largest hail", value: `2"`, place: "Enid, OK", kind: "hail" },
          { label: "Tornado reports", value: "1", place: "KS", kind: "tornado" },
        ],
      },
    });
    expect(cues.map((c) => c.text)).toEqual([
      "1 tornado report came in today, and 16 severe weather reports in all.",
      "Plus 12 damaging wind reports and 3 large hail reports.",
      "So where was the worst of it?",
      "Largest hail: 2 inches, near Enid, Oklahoma.",
      "Tornado reports came from Kansas.",
    ]);
    expect(cues.map((c) => c.at)).toEqual([...cues.map((c) => c.at)].sort((a, b) => a - b));
  });

  it("names each day of the week ahead and the busiest one", () => {
    const day = (short: string, n: number, level: number, code: string | null, prob = 0) => ({ label: short, short, n, code, prob, level, risk: code ? "Slight Risk (2 of 5)" : "" });
    const cues = narration({ template: "weekly.html", data: { days: [day("Sun", 1, 0, null), day("Mon", 2, 2, "SLGT"), day("Thu", 5, 2, null, 15)] } });
    expect(cues.map((c) => c.text)).toContain("Monday, Slight Risk.");
    expect(cues.map((c) => c.text)).toContain("Thursday, a 15 percent chance.");
    expect(cues[0]!.text).toBe("Severe storms are possible on 2 of the next 3 days.");
    // The question, then its answer.
    const q = cues.findIndex((c) => c.text === "So which day looks the worst?");
    expect(cues[q + 1]!.text).toBe("Monday, with a Slight Risk.");
    for (let i = 1; i < cues.length; i++) expect(cues[i]!.at).toBeGreaterThan(cues[i - 1]!.at);
  });

  it("asks no question about a quiet week", () => {
    const cues = narration({ template: "weekly.html", data: { days: [{ label: "Sun", short: "Sun", n: 1, code: null, prob: 0, level: 0, risk: "" }] } });
    expect(cues[0]!.text).toMatch(/^No severe storms are in the outlook/);
    expect(cues.map((c) => c.text)).not.toContain("So which day looks the worst?");
  });

  it("opens the outlook on its hook, then asks if your town is in it", () => {
    const fc = (p: string) => ({ features: [{ properties: { LABEL: p } }] });
    const outlook = { risk: "Enhanced", level: 3, region: "Ohio Valley", summary: "Storms this afternoon. More later.", date: "Monday, November 30" };
    const cues = narration({ template: "outlook.html", data: { outlook, torn: fc("0.10"), wind: fc("0.30"), hail: fc("0.15") } });
    expect(cues.map((c) => c.text).slice(0, 3)).toEqual([
      "Tornadoes are possible today in the Ohio Valley. It's an Enhanced Risk, level 3 of 5.",
      "Is your town in it?",
      "The tornado threat peaks at 10 percent.",
    ]);
    expect(outlookHook(outlook, 10).lines).toEqual(["Tornadoes possible", "in the Ohio Valley"]);
    expect(outlookHook({ ...outlook, region: "South Texas" }, 2).lines).toEqual(["Severe storms possible", "in South Texas"]);
    expect(outlookHook({ risk: null, level: 0, region: "" }, 0).lines).toEqual(["No severe storms", "expected today"]);
  });

  // Two real ones, which ran past the end of the video and lost their last words.
  const LONG = {
    "Dec 22, 2026":
      "Severe thunderstorms capable of producing large hail, damaging winds, and a few tornadoes, a couple of which could be strong, will be possible from parts of the southern/central Plains into the lower Mississippi Valley and central Gulf Coast states this afternoon through tonight.",
    "Jun 10, 2026":
      "Scattered to numerous severe thunderstorms with potential for large hail in excess of two inches in diameter, a few strong tornadoes and damaging winds with gusts over 75 mph are expected this afternoon and evening across parts of the Upper Mississippi Valley and Midwest.",
  };
  it.each(Object.entries(LONG))("reads all of the long summary of %s before the outlook's end card", (_, summary) => {
    const fc = { features: [{ properties: { LABEL: "0.15" } }] };
    const cues = narration({ template: "outlook.html", data: { outlook: { risk: "Slight", level: 2, region: "Ozarks", summary, date: "" }, torn: fc, wind: fc, hail: fc } });
    const last = cues.at(-1)!;
    expect(last.text).toBe(spoken(summary));
    // The page's own time for it (outlook.html: the summary from 19.1 s).
    expect(readFileSync(path.resolve(import.meta.dirname, "outlook.html"), "utf8")).toContain("END = SUM0 + (D.outlook.summarySeconds || 9.4)");
    // Dec 22's took Brian 15.3 s.
    expect(19.1 + summarySeconds(summary)).toBeGreaterThan(last.at + 15.3);
    expect(summarySeconds("A few storms may be severe today.")).toBe(9.4);
  });

  it("opens the tropical update on the storm and asks where it's headed", () => {
    const storm = { title: "Hurricane Rafael", stage: "Category 2 hurricane", windMph: 105, moving: "NW at 12 mph", ahead: null, forecast: [{ stage: "Category 3 hurricane", windMph: 115, when: "Thu 2 PM" }] };
    expect(narration({ template: "tropical.html", data: { storm } }).map((c) => c.text)).toEqual([
      "Hurricane Rafael: a Category 2 hurricane, with 105 miles per hour winds.",
      "It's moving northwest at 12 miles per hour.",
      "Where is it headed?",
      "By Thursday 2 PM, it's forecast to be a Category 3 hurricane with 115 miles per hour winds.",
    ]);
  });

  it("has nothing to say for an unknown page", () => {
    expect(narration({ template: "nope.html", data: {} })).toEqual([]);
  });
});

describe("layout", () => {
  it("starts each line at its cue unless the one before is still talking", () => {
    expect(layout([{ at: 0.4, text: "a" }, { at: 3, text: "b" }, { at: 4, text: "c" }], [2, 3, 1])).toEqual([0.4, 3, 6.4]);
  });
});

describe("fire narration", () => {
  it("reads the fire's size, containment and growth", () => {
    const cues = narration({ template: "fire.html", data: { count: 12, fire: { name: "Three Queens Fire", state: "Washington", acres: 9575, contained: 33, growth: 1200, personnel: 29, days: 91 } } });
    expect(cues.map((c) => c.text)).toEqual([
      "The Three Queens Fire in Washington grew by 1,200 acres since yesterday.",
      "It's one of 12 large wildfires burning in the U.S. right now.",
      "How big is it now?",
      "9,575 acres, 33 percent contained.",
      "It has been burning for 91 days.",
      "About 29 firefighters and support crew are working on it.",
      "If you're nearby, follow evacuation orders from local officials.",
    ]);
  });

  it("waits with each scene until the line before it has been read", () => {
    const d = { count: 23, fire: { name: "Cottonwood Peak Fire", state: "New Mexico", acres: 128_450, contained: 12, growth: 24_310, personnel: 1482, days: 17 } };
    const cues = narration({ template: "fire.html", data: d });
    const t = fireTiming(d);
    // As long as Brian took for them on Dec 24, 2026.
    const lengths = [5.6, 3.4, 1.0, 4.1, 1.9, 4.5, 3.2];
    expect(tempos(cues, lengths, t.end)).toEqual(lengths.map(() => 1));
    const starts = layout(cues, lengths);
    starts.forEach((s, i) => expect(s - cues[i]!.at).toBeLessThan(0.1));
    // The question and the numbers come up with their lines, and the advice is over before the end card.
    expect(cues[2]!.at - t.question).toBeCloseTo(0.1);
    expect(cues[3]!.at - t.stats).toBeCloseTo(0.1);
    expect(starts.at(-1)! + lengths.at(-1)!).toBeLessThan(t.end);
  });

  it("estimates a line with numbers as they're read out", () => {
    // 4.1 s with Brian; by its letters alone it would be 2.2.
    expect(readSeconds("128,450 acres, 12 percent contained.")).toBeCloseTo(4.1, 1);
  });
});
