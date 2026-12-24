import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LESSONS, lessonVideo } from "./kinds/lesson";
import { isAnother, outcome, replaces, shortDay, upToday } from "./post";
import { repeatOf, type Memory, type Post } from "./variety";
import { videoId } from "./youtube";

const at = (s: string) => Date.parse(s);
const post = (key: string, when: string, more: Partial<Post> = {}): Post => ({ at: at(when), key, title: key, look: 0, question: 0, titleStyle: 0, ...more });
const ran = (r: Partial<Parameters<typeof outcome>[0]>) => outcome({ uploaded: 0, missed: 0, another: false, scheduled: true, ...r });

describe("what a run counts as", () => {
  it("is today's video, also when it takes the place of an older copy", () => {
    // SHORTS_REPLACE makes no difference: a remade outlook is today's outlook, and today's own mustn't follow it.
    expect(ran({ uploaded: 1, scheduled: false, another: isAnother("outlook", { SHORTS_REPLACE: "3JD6eRjEeto" }) }).posted).toBe(true);
    // A past storm or a lesson by its name isn't today's, which still goes up.
    expect(ran({ uploaded: 1, scheduled: false, another: isAnother("snow", { SHORTS_SNOW_UNTIL: "2026-12-10T12:00Z" }) }).posted).toBe(false);
    expect(ran({ uploaded: 1, scheduled: false, another: isAnother("lesson", { SHORTS_LESSON: "hail" }) }).posted).toBe(false);
    // The workflow passes `until` to every kind; the outlook has none.
    expect(isAnother("outlook", { SHORTS_SNOW_UNTIL: "2026-12-10T12:00Z", SHORTS_REVIEW_UNTIL: "2026-12-10T12:00Z" })).toBe(false);
  });

  it("is another try later when it isn't up, with the kind's memory as it was", () => {
    // A saved memory would have the fire compared with today's sizes instead of yesterday's.
    expect(ran({ missed: 1 })).toEqual({ posted: false, retry: true, remember: false });
    expect(ran({ missed: 1, scheduled: false }).retry).toBe(false);
    expect(ran({ uploaded: 1 })).toEqual({ posted: true, retry: false, remember: true });
  });

  it("isn't done for today while one of two storms isn't up, and leaves out the one that is", () => {
    expect(ran({ uploaded: 1, missed: 1 })).toEqual({ posted: false, retry: true, remember: true });
    const memory: Memory = { posts: [post("tropical-al182026", "2026-10-02T15:50:00Z")] };
    expect(upToday({ key: "tropical-al182026" }, "tropical", memory, "2026-10-02")?.key).toBe("tropical-al182026");
    expect(upToday({ key: "tropical-al192026" }, "tropical", memory, "2026-10-02")).toBeNull();
    expect(upToday({ key: "tropical-al182026" }, "tropical", memory, "2026-10-03")).toBeNull();
    // A past storm's snowfall made this morning isn't today's.
    expect(upToday({ key: "snow" }, "snow", { posts: [post("snow", "2026-12-24T14:00:00Z", { another: true })] }, "2026-12-24")).toBeNull();
  });

  it("goes by the day a video is for, not by the minute it was up", () => {
    // Last night's recap, started at 11:50Z and up at 12:01Z, when the next storm day has begun.
    const memory: Memory = { posts: [post("recap", "2026-12-23T12:01:00Z", { day: "2026-12-22" })] };
    expect(upToday({ key: "recap" }, "recap", memory, "2026-12-23")).toBeNull();
    expect(upToday({ key: "recap" }, "recap", memory, "2026-12-22")).not.toBeNull();
  });

  it("goes by the Short's own day", () => {
    // The fire backup that started at 8:16 PM Eastern; the recap that came 5 hours late, past 4 AM.
    expect(shortDay("fire", at("2026-10-15T00:16:00Z"))).toBe("2026-10-14");
    expect(shortDay("recap", at("2026-10-21T08:20:00Z"))).toBe("2026-10-20");
    expect(shortDay("recap", at("2026-10-21T12:05:00Z"))).toBe("2026-10-21");
    expect(shortDay("seasonal", at("2026-12-17T14:45:00Z"))).toBe("2026-12");
  });

  it("doesn't make this week's lesson a second time after one asked for by name", () => {
    const lesson = LESSONS.find((l) => l.id === "hail")!;
    const v = lessonVideo(lesson, 1, 1);
    const memory: Memory = { posts: [post(v.key, "2026-12-28T15:00:00Z", { another: true, ...v.repeat })] };
    expect(repeatOf(v, memory, at("2026-12-30T17:20:00Z"))).not.toBeNull();
    expect(repeatOf(v, memory, at("2027-02-03T17:20:00Z"))).toBeNull();
  });
});

describe("taking the place of an older copy", () => {
  const env = { SHORTS_REPLACE: "https://youtu.be/0JW30xOehfg" };
  it("only with one video, before anything is made", () => {
    expect(replaces({}, 2, videoId)).toBeNull();
    expect(replaces(env, 1, videoId)).toBe("0JW30xOehfg");
    expect(() => replaces(env, 2, videoId)).toThrow("this run has 2");
    expect(() => replaces(env, 0, videoId)).toThrow("this run has none");
    expect(() => replaces({ SHORTS_REPLACE: "the hail one" }, 1, videoId)).toThrow("isn't a YouTube video");
  });
});

describe("the workflow", () => {
  const yml = readFileSync(path.resolve(import.meta.dirname, "../.github/workflows/youtube-shorts.yml"), "utf8");
  /** The conditions of the steps that save something under `key`, and of the steps that write it. */
  const conditions = (part: string) => yml.split(/\n {6}- /).filter((s) => s.includes(part)).map((s) => /\n? *if: (.*)/.exec(s)?.[1]);

  it("does what the run decided", () => {
    expect(conditions("shorts/.posted/at").concat(conditions("path: shorts/.posted\n          key: shorts-posted-et-${{ env.SHORTS_KIND }}-${{ steps.today.outputs.date }}\n").filter((c) => c?.includes("make")))).toEqual([
      "always() && steps.make.outputs.posted == 'true'",
      "always() && steps.make.outputs.posted == 'true'",
    ]);
    expect(conditions("shorts/.retry")).toEqual(["always() && steps.make.outputs.retry == 'true'", "always() && steps.make.outputs.retry == 'true'"]);
    expect(conditions("shorts/.quiet")).toEqual(["always() && steps.make.outputs.quiet == 'true'", "always() && steps.make.outputs.quiet == 'true'"]);
    // A key of its own each run (a cache can't be written over), and not the one that stops the day's later runs.
    expect(yml).toContain("key: shorts-posted-et-${{ env.SHORTS_KIND }}-${{ steps.today.outputs.date }}-quiet-${{ github.run_id }}");
    expect(yml).toContain("SHORTS_DAY: ${{ steps.today.outputs.date }}");
    expect(yml).toContain("key: shorts-retry-${{ env.SHORTS_KIND }}-${{ steps.today.outputs.date }}-${{ github.run_id }}");
    expect(conditions("path: shorts/.state").filter((c) => c?.includes("always()"))).toEqual([
      "always() && steps.go.outputs.go == 'true' && steps.make.outputs.remember != 'false' && hashFiles('shorts/.state/*') != ''",
    ]);
  });
});
