import { describe, expect, it } from "vitest";
import { narration, outlookHook, spoken } from "./narration";
import { layout } from "./voice";

describe("spoken", () => {
  it("spells out units, states, days and compass points", () => {
    expect(spoken(`Largest hail: 2.75", near Lubbock, TX.`)).toBe("Largest hail: 2.75 inches, near Lubbock, Texas.");
    expect(spoken("Largest hail: 1.75 in, near Crowell, TX.")).toBe("Largest hail: 1.75 inches, near Crowell, Texas.");
    expect(spoken("12 reports came in: 1 tornado")).toBe("12 reports came in: 1 tornado");
    expect(spoken(`Strongest gust: 1" and 80 mph`)).toBe("Strongest gust: 1 inch and 80 miles per hour");
    expect(spoken("moving NNW at 12 mph, then NE at 5 mph")).toBe("moving north-northwest at 12 miles per hour, then northeast at 5 miles per hour");
    expect(spoken("By Thu 2 PM, a 15% chance")).toBe("By Thursday 2 PM, a 15 percent chance");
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
    expect(layout([{ at: 0.4, text: "a" }, { at: 3, text: "b" }, { at: 4, text: "c" }], [2, 3, 1])).toEqual([0.4, 3, 6.25]);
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
});
