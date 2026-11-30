import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fireRepeat } from "./kinds/fire";
import { tropicalRepeat } from "./kinds/tropical";
import { narration } from "./narration";
import { chooseVariety, freshTitle, LOOKS, QUESTIONS, readMemory, repeatOf, rotate, TITLE_STYLES, varietyData, writeMemory, type Memory, type Post } from "./variety";

const post = (over: Partial<Post> = {}): Post => ({ at: Date.now(), key: "k", title: "t", look: 0, question: 0, titleStyle: 0, ...over });

describe("the memory of recent posts", () => {
  it("round-trips, keeps the last 60, and starts empty", () => {
    const dir = mkdtempSync(join(tmpdir(), "variety-"));
    expect(readMemory(dir, "fire")).toEqual({ posts: [] });
    writeMemory(dir, "fire", { posts: Array.from({ length: 70 }, (_, i) => post({ key: `k${i}` })) });
    const m = readMemory(dir, "fire");
    expect(m.posts).toHaveLength(60);
    expect(m.posts.at(-1)!.key).toBe("k69");
    expect(readMemory(dir, "snow").posts).toEqual([]);
  });

  it("finds the same news within its window, and nothing else", () => {
    const now = Date.parse("2026-11-30T12:00:00Z");
    const m: Memory = { posts: [post({ at: now - 20 * 3_600_000, subject: "fire:1", fingerprint: "9600 ac, 70%" })] };
    const v = (fingerprint: string, withinHours = 24) => ({ repeat: { subject: "fire:1", fingerprint, withinHours } });
    expect(repeatOf(v("9600 ac, 70%"), m, now)).not.toBeNull();
    expect(repeatOf(v("12000 ac, 70%"), m, now)).toBeNull();
    expect(repeatOf(v("9600 ac, 70%", 12), m, now)).toBeNull();
    expect(repeatOf({}, m, now)).toBeNull();
  });
});

describe("repeat fingerprints", () => {
  it("treats the Three Queens Fire at 9,575 acres and 75% as the same news every day", () => {
    const a = fireRepeat({ id: "WA-1", acres: 9575, contained: 75 });
    expect(a).toEqual(fireRepeat({ id: "WA-1", acres: 9575, contained: 75 }));
    expect(a.fingerprint).toBe(fireRepeat({ id: "WA-1", acres: 9620, contained: 79 }).fingerprint);
    // Real growth or containment progress is news.
    expect(a.fingerprint).not.toBe(fireRepeat({ id: "WA-1", acres: 11_000, contained: 75 }).fingerprint);
    expect(a.fingerprint).not.toBe(fireRepeat({ id: "WA-1", acres: 9575, contained: 85 }).fingerprint);
  });

  it("treats a tropical storm wobbling between 40 and 50 mph as the same news, and a hurricane as new", () => {
    const at = (kt: number, label = "TS") => tropicalRepeat({ id: "al22", label, classification: "TS", windKt: kt }).fingerprint;
    expect(at(35)).toBe(at(43)); // 40 and 50 mph
    expect(at(43)).not.toBe(at(65, "H1"));
  });
});

describe("rotation", () => {
  it("never repeats the last pick when there's a choice, nor the one before when there are 3 or more", () => {
    for (let seed = 0; seed < 50; seed++) {
      expect(rotate(5, 2, seed)).not.toBe(2);
      expect([2, 4]).not.toContain(rotate(5, [2, 4], seed));
      expect(rotate(3, [0, 1], seed)).toBe(2);
      expect(rotate(2, [0, 1], seed)).toBe(1);
    }
    expect(rotate(1, 0, 7)).toBe(0);
    expect(new Set(Array.from({ length: 40 }, (_, seed) => rotate(5, undefined, seed))).size).toBe(5);
  });

  it("gives each post a look, a layout, a question and a title style unlike the last two posts'", () => {
    const before = post({ look: 3, question: 1, titleStyle: 1, layout: 1 });
    const last = post({ look: 1, question: 2, titleStyle: 0, layout: 0 });
    for (const day of ["2026-12-01", "2026-12-02", "2026-12-03"]) {
      const c = chooseVariety({ key: "outlook", template: "outlook.html" }, { posts: [before, last] }, day);
      expect([1, 3]).not.toContain(c.look);
      expect([1, 2]).not.toContain(c.question);
      expect(c.titleStyle).toBe(2);
      expect(c.layout).toBe(2);
      expect(varietyData({ template: "outlook.html" }, c)).toMatchObject({ accent: LOOKS[c.look]!.accent, question: QUESTIONS["outlook.html"]![c.question] });
    }
  });
});

describe("the narrator asks the question on screen", () => {
  it("swaps the page's own question for the rotated one", () => {
    const storm = { title: "Hurricane Rafael", stage: "Category 2 hurricane", windMph: 105, moving: null, ahead: null, forecast: [{ stage: "Category 3 hurricane", windMph: 115, when: "Thu 2 PM" }] };
    const texts = (variety?: object) => narration({ template: "tropical.html", data: { storm, ...(variety ? { variety } : {}) } }).map((c) => c.text);
    expect(texts()).toContain("Where is it headed?");
    expect(texts({ question: "What's next for it?" })).toContain("What's next for it?");
    expect(texts({ question: "What's next for it?" })).not.toContain("Where is it headed?");
  });
});

describe("fresh titles", () => {
  const pages: Record<string, Record<string, unknown>> = {
    "outlook.html": { outlook: { risk: "Enhanced", level: 3, region: "Ohio Valley", hook: ["Tornadoes possible", "in the Ohio Valley"] } },
    "recap.html": { counts: { tornado: 56, wind: 679, hail: 379 }, highlights: [{ label: "Largest hail", value: "4.5 in", place: "La Center, KY" }] },
    "snow.html": { counts: { total: 400, inch: 300, six: 120, foot: 11 }, top: [{ value: "40.3 in", inches: 40.3, place: "Adams, NY" }] },
    "tropical.html": { storm: { title: "Hurricane Rafael", stage: "Category 2 hurricane", windMph: 105, ahead: "Forecast to reach Category 3" } },
    "fire.html": { fire: { name: "Delta Fire", state: "Oregon", acres: 48_210, contained: 12, growth: 9_340 } },
    "weekly.html": { days: [{ label: "Mon, Dec 1", level: 0, prob: 0 }, { label: "Tue, Dec 2", level: 2, prob: 0 }, { label: "Thu, Dec 4", level: 2, prob: 15 }] },
  };

  it.each(Object.entries(pages))("%s has distinct titles in every style, each a Short's under 100 characters", (template, data) => {
    const titles = Array.from({ length: TITLE_STYLES[template]! }, (_, style) => freshTitle({ template, data, title: "Kept #shorts" }, style));
    for (const t of titles) {
      expect(t).toBeTruthy();
      expect(t!.length).toBeLessThanOrEqual(100);
      expect(t).toMatch(/#shorts$/);
    }
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("reads like the story", () => {
    const t = (template: string, style: number) => freshTitle({ template, data: pages[template]!, title: "" }, style);
    expect(t("outlook.html", 0)).toBe("Tornadoes possible in the Ohio Valley today: Enhanced Risk #shorts");
    expect(t("outlook.html", 2)).toBe("Is your town in today's Enhanced Risk? Ohio Valley storms #shorts");
    expect(t("fire.html", 0)).toBe("Delta Fire grew 9,340 acres in a day #shorts");
    expect(t("tropical.html", 1)).toBe("Hurricane Rafael: forecast to reach Category 3 #shorts");
    expect(t("recap.html", 1)).toBe("Largest hail: 4.5 in near La Center, KY, in today's storms #shorts");
  });

  it("keeps the kind's own title where there's no story to lead with", () => {
    expect(freshTitle({ template: "outlook.html", data: { outlook: { risk: null } }, title: "Kept" }, 0)).toBeNull();
    expect(freshTitle({ template: "breaking.html", data: {}, title: "Kept" }, 0)).toBeNull();
  });
});
