import type { PostDto } from "../community";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const repo = vi.hoisted(() => ({ listPosts: vi.fn() }));
vi.mock("./community-repo", async (orig) => ({ ...(await orig<typeof import("./community-repo")>()), ...repo }));
const { fromRecent, postsForVisitors } = await import("./shared-posts");

const page = (id: string) => ({ posts: [{ id }], nextCursor: null });
let user = 0;
const query = () => ({ sort: "user" as const, username: `u${user++}` });

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 24) });
  repo.listPosts.mockReset();
});
afterEach(() => void vi.useRealTimers());

describe("reports for visitors", () => {
  it("cost one look into the database however many ask, and are new again after ten seconds", async () => {
    const q = query();
    repo.listPosts.mockResolvedValue(page("a"));
    await Promise.all(Array.from({ length: 500 }, () => postsForVisitors(q)));
    expect(repo.listPosts).toHaveBeenCalledTimes(1);
    expect(repo.listPosts).toHaveBeenCalledWith(q, null);
    repo.listPosts.mockResolvedValue(page("b"));
    vi.advanceTimersByTime(10_000);
    expect(await postsForVisitors(q)).toEqual(page("b"));
  });

  it("don't mix up two questions, or let one caller's changes reach the next", async () => {
    const [q, other] = [query(), query()];
    repo.listPosts.mockImplementation(async (asked) => page(asked.username));
    (await postsForVisitors(q)).posts = [];
    expect(await postsForVisitors(q)).toEqual(page(q.username));
    expect(await postsForVisitors(other)).toEqual(page(other.username));
  });

  it("stay up for a minute when the database fails, and no longer", async () => {
    const q = query();
    repo.listPosts.mockResolvedValueOnce(page("a")).mockRejectedValue(new Error("gone"));
    await postsForVisitors(q);
    vi.advanceTimersByTime(60_000);
    expect(await postsForVisitors(q)).toEqual(page("a"));
    vi.advanceTimersByTime(20_000);
    await expect(postsForVisitors(q)).rejects.toThrow("gone");
  });

  it("near thousands of different places cost one look as well", async () => {
    repo.listPosts.mockImplementation(async (asked) => (asked.limit ? { posts: storm, nextCursor: null } : page("asked for")));
    const answers = await Promise.all(
      Array.from({ length: 1_000 }, (_, i) => {
        const at = 35 + i / 10_000;
        return i % 2 ? postsForVisitors({ sort: "nearby", origin: { lat: at, lon: -97 }, radiusKm: 160 }) : postsForVisitors({ sort: "bbox", hours: 6, bbox: { west: -98, south: at - 1, east: -96, north: at + 1 } });
      }),
    );
    expect(repo.listPosts).toHaveBeenCalledTimes(1);
    expect(answers[0]!.posts).toHaveLength(60);
    expect(answers[1]!.posts).toHaveLength(20);
  });
});

const NOW = Date.UTC(2026, 11, 24);
/** 60 reports, one a minute, newest first, a little further north each. */
const storm = Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, lat: 35 + i / 100, lon: -97, createdAt: NOW - i * 60_000 }) as PostDto);

describe("an answer from the latest reports", () => {
  const near = { sort: "nearby" as const, origin: { lat: 35, lon: -97 }, radiusKm: 160 };
  const box = { sort: "bbox" as const, hours: 6, bbox: { west: -98, south: 35.1, east: -96, north: 35.2 } };

  it("has the newest page nearby, with distances and where the next one starts", () => {
    const got = fromRecent(near, storm, NOW)!;
    expect(got.posts.map((p) => p.id)).toEqual(storm.slice(0, 20).map((p) => p.id));
    expect(got.posts[10]!.distanceKm).toBeCloseTo(11.1, 0);
    expect(got.nextCursor).toBe(`${storm[19]!.createdAt}_s19`);
  });

  it("isn't given when there may be older ones to show", () => {
    expect(fromRecent(near, storm.slice(0, 20), NOW)).toBeNull();
    expect(fromRecent({ ...near, cursor: "1_a" }, storm, NOW)).toBeNull();
    expect(fromRecent({ ...box, hours: 24 }, storm, NOW)).toBeNull();
    // The list is full: it may not reach six hours back.
    const full = Array.from({ length: 1_000 }, (_, i) => ({ ...storm[0]!, id: `f${i}`, lat: 45 }));
    expect(fromRecent(box, full, NOW)).toBeNull();
  });

  it("has what's in the box and new enough", () => {
    expect(fromRecent(box, storm, NOW)!.posts.map((p) => p.id)).toEqual(storm.slice(10, 21).map((p) => p.id));
    expect(fromRecent(box, storm, NOW + 6 * 3_600_000 - 15 * 60_000)!.posts).toHaveLength(6);
  });
});
