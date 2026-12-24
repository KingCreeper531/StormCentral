import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { answerFirst, isExtra, noRoom } from "./shed";

describe("what gives way when the server is full", () => {
  it("is what nobody's safety depends on", () => {
    for (const url of ["/api/posts?sort=nearby", "/api/auth/me", "/api/news", "/u/somebody", "/api/gis?url=x", "/api/flood-zones/13/1/2"]) expect(isExtra(url), url).toBe(true);
    for (const url of ["/", "/?mode=severe", "/api/alerts?scope=national", "/api/hazards?sources=nws", "/api/storm-cells", "/api/storm-eta?lat=1", "/api/lightning?lat=1", "/api/radar/noaa", "/api/tropical", "/api/health", "/_next/static/x.js", "/api/something-new", "/api/auth/login"])
      expect(isExtra(url), url).toBe(false);
    expect(isExtra("/", true)).toBe(true);
  });

  it("isn't turned away while there's room", () => {
    expect(noRoom(23, 1)).toBe(false);
    expect(noRoom(500, 0.6)).toBe(false);
    expect(noRoom(24, 1)).toBe(true);
  });

  describe("on a server", () => {
    /** Each answer keeps the processor busy for 10 ms, in turns, as Next.js does. */
    const server = createServer(async (_req, res) => {
      for (let i = 0; i < 5; i++) {
        for (const until = performance.now() + 2; performance.now() < until; );
        await new Promise((r) => setImmediate(r));
      }
      res.end("{}");
    });
    let base = "";
    beforeAll(async () => {
      answerFirst({ isVisitor: () => false, answerVisitor: async () => false }, { directRoute: () => undefined, answerDirectly: async () => {} });
      await new Promise<void>((r) => void server.listen(0, "127.0.0.1", r));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterAll(() => void server.close());

    it("answers every warning in a rush of extras", async () => {
      const seen = { posts: [] as number[], alerts: [] as number[] };
      const until = Date.now() + 1_500;
      const ask = async (path: string, into: number[]) => {
        while (Date.now() < until) {
          const res = await fetch(base + path);
          await res.arrayBuffer();
          into.push(res.status);
          if (res.status === 503) await new Promise((r) => setTimeout(r, 50));
        }
      };
      await Promise.all([...Array.from({ length: 80 }, () => ask("/api/posts", seen.posts)), ...Array.from({ length: 4 }, () => ask("/api/alerts", seen.alerts))]);
      expect(new Set(seen.alerts)).toEqual(new Set([200]));
      expect(new Set(seen.posts)).toEqual(new Set([200, 503]));
    });
  });
});
