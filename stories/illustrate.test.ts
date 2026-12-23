import { afterEach, describe, expect, it, vi } from "vitest";
import type { Briefing } from "./collect";
import { withPictures, type Tools } from "./illustrate";
import type { PublishedStory } from "./publish";
import type { Studio } from "./studio";

const briefing: Briefing = { gathered: "2026-12-23T11:25:00.000Z", day: "", sources: [], missing: [] };
const story = (id: string): PublishedStory => ({ id, headline: `Flash flood warnings in Georgia ${id}`, dek: "", topic: "flood", region: "Georgia", importance: 4, paragraphs: ["Heavy rain."], published: "2026-12-23T11:25:00.000Z", sourceLinks: [] });
const drawn = { width: 1200, height: 800, files: { large: new Uint8Array(1), medium: new Uint8Array(1), small: new Uint8Array(1) } };
const studio = (): Studio & { closed: boolean } => ({
  closed: false,
  draw: async () => drawn,
  difference: async () => 0,
  async close() {
    this.closed = true;
  },
});
const png = () => new Response(new Uint8Array(3), { headers: { "content-type": "image/png" } });

describe("the time for pictures", () => {
  afterEach(() => vi.useRealTimers());

  it("ends every request and asks for nothing more, so the job ends too", async () => {
    vi.useFakeTimers();
    let asked = 0;
    const open = new Set<string>();
    const s = studio();
    // Every server answers after 25 seconds, just under a request's own limit.
    const tools: Tools = {
      open: async () => s,
      look: () => async () => null,
      save: () => {},
      get: (stop) => (url) =>
        new Promise((resolve, reject) => {
          asked++;
          open.add(url);
          const end = (say: () => void) => () => (open.delete(url), say());
          setTimeout(end(() => resolve(url.includes("US.png") ? png() : Response.json({ features: [] }))), 25_000);
          stop.addEventListener("abort", end(() => reject(stop.reason)), { once: true });
        }),
    };
    const run = withPictures(["a", "b", "c", "d", "e", "f"].map(story), briefing, tools, 120_000, () => {});
    await vi.advanceTimersByTimeAsync(121_000);
    const { stories } = await run;
    expect(stories.map((x) => x.id)).toEqual(["a", "b", "c", "d", "e", "f"]);
    // What was done by then is kept.
    expect(stories[0]!.pictures).toHaveLength(1);
    expect(stories[5]!.pictures).toBeUndefined();
    expect(s.closed).toBe(true);
    const before = asked;
    expect(open.size).toBe(0);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(asked).toBe(before);
  });

  it("is enough to ask a server again that failed once", async () => {
    vi.useFakeTimers();
    const asked = new Map<string, number>();
    const get = () => async (url: string) => {
      asked.set(url, (asked.get(url) ?? 0) + 1);
      if (asked.get(url) === 1) return new Response("", { status: 503 });
      return url.includes("US.png") ? png() : Response.json({ features: [] });
    };
    const run = withPictures([story("a")], briefing, { open: async () => studio(), look: () => async () => null, save: () => {}, get }, 60_000, () => {});
    await vi.advanceTimersByTimeAsync(59_000);
    expect((await run).stories[0]!.pictures).toHaveLength(1);
    expect(Math.max(...asked.values())).toBe(2);
  });

  it("isn't held up by a browser that won't close", async () => {
    vi.useFakeTimers();
    const tools: Tools = { open: async () => ({ ...studio(), close: () => new Promise(() => {}) }), look: () => async () => null, save: () => {}, get: () => async () => Response.json({ features: [] }) };
    const run = withPictures([story("a")], briefing, tools, 60_000, () => {});
    await vi.advanceTimersByTimeAsync(15_000);
    expect((await run).stories).toHaveLength(1);
  });

  it("isn't waited for when the work is done, or when no picture can be drawn at all", async () => {
    const none: Tools = { open: async () => studio(), look: () => async () => null, save: () => {}, get: () => async () => Response.json({ features: [] }) };
    expect((await withPictures([story("a")], briefing, none, 60_000, () => {})).stories).toHaveLength(1);
    const noChrome: Tools = { ...none, open: async () => Promise.reject(new Error("no Chrome")) };
    const said: string[] = [];
    expect(await withPictures([story("a")], briefing, noChrome, 60_000, (l) => said.push(l))).toEqual({ stories: [story("a")], offices: [] });
    expect(said).toEqual(["Pictures: no Chrome"]);
  });
});
