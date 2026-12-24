import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const repo = vi.hoisted(() => ({ listPosts: vi.fn() }));
vi.mock("./community-repo", () => repo);
const { postsForVisitors } = await import("./shared-posts");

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
});
