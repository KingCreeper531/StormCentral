import type { IncomingMessage, ServerResponse } from "node:http";
import { beforeEach, describe, expect, it, vi } from "vitest";

const shared = vi.hoisted(() => ({ postsForVisitors: vi.fn() }));
const jar = vi.hoisted(() => ({ get: () => undefined }));
vi.mock("./shared-posts", async (orig) => ({ ...(await orig<typeof import("./shared-posts")>()), ...shared }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
const { answerVisitor, isVisitor } = await import("./visitors");
const me = await import("@/app/api/auth/me/route");
const posts = await import("@/app/api/posts/route");

const request = (url: string, headers: Record<string, string> = {}, method = "GET") => ({ url, headers, method }) as unknown as IncomingMessage;
async function ask(url: string, now: number) {
  const sent = { headers: {} as Record<string, string>, body: "" };
  const res = { writeHead: (_s: number, h: Record<string, string>) => (sent.headers = h), end: (b: string) => (sent.body = b) } as unknown as ServerResponse;
  return (await answerVisitor(request(url), res, now)) && { cache: sent.headers["Cache-Control"], data: JSON.parse(sent.body) as unknown };
}
const routes = async (res: Response) => ({ cache: res.headers.get("Cache-Control"), data: (await res.json()) as unknown });

beforeEach(() => void shared.postsForVisitors.mockReset());

describe("visitors who aren't signed in", () => {
  it("are told apart by their session, never answered in somebody else's place", () => {
    expect(isVisitor(request("/api/auth/me"))).toBe(true);
    expect(isVisitor(request("/api/posts?sort=nearby", { cookie: "a=b" }))).toBe(true);
    for (const cookie of ["sc_session=x", "a=b; __Host-sc_session=x"]) expect(isVisitor(request("/api/posts", { cookie }))).toBe(false);
    expect(isVisitor(request("/api/posts", {}, "POST"))).toBe(false);
    expect(isVisitor(request("/api/posts/some-id/comments"))).toBe(false);
    expect(isVisitor(request("/api/posts?sort=nearby", { "user-agent": "StormCentral/1.0" }))).toBe(false);
  });

  it("get what the routes would say", async () => {
    expect(await ask("/api/auth/me", 0)).toEqual(await routes(await me.GET()));
    shared.postsForVisitors.mockImplementation(async (q: unknown) => ({ posts: [q], nextCursor: null }));
    const url = "/api/posts?sort=nearby&lat=35.22&lon=-97.44&radiusKm=161";
    await ask(url, 0);
    expect(await ask(url, 1)).toEqual(await routes(await posts.GET(new Request(`https://x${url}`))));
  });

  it("leave the route a request now and then, a bad one, and one that failed", async () => {
    shared.postsForVisitors.mockResolvedValue({ posts: [], nextCursor: null });
    expect(await ask("/api/posts?sort=bbox", 99_999)).toBe(false); // a bad question isn't the one it gets
    expect(await ask("/api/posts", 100_000)).toBe(false);
    expect(await ask("/api/posts", 119_999)).toBeTruthy();
    expect(await ask("/api/posts", 120_000)).toBe(false);
    expect(await ask("/api/posts?sort=bbox", 120_001)).toBe(false);
    shared.postsForVisitors.mockRejectedValue(new Error("gone"));
    expect(await ask("/api/posts", 120_002)).toBe(false);
  });
});
