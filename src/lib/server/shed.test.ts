import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { answerFirst, forMember, isExtra, noRoom } from "./shed";

describe("what gives way when the server is full", () => {
  it("is what nobody's safety depends on", () => {
    for (const url of ["/api/posts?sort=nearby", "/api/auth/me", "/api/news", "/api/gis?url=x", "/api/flood-zones/13/1/2", "/api/places?q=norman", "/api/living", "/api/living/snow-1798416000-1024.png"]) expect(isExtra(url), url).toBe(true);
    for (const url of ["/", "/?mode=severe", "/api/alerts?scope=national", "/api/hazards?sources=nws", "/api/storm-cells", "/api/storm-eta?lat=1", "/api/lightning?lat=1", "/api/radar/noaa", "/api/tropical", "/api/health", "/_next/static/x.js", "/api/something-new", "/api/places/names?square=1", "/u/somebody", "/news", "/settings?x=1", "/community", "/moderation", "/api/spotter-warnings", "/api/auth/login"])
      expect(isExtra(url), url).toBe(false);
    expect(isExtra("/", true)).toBe(true);
  });

  it("isn't turned away while there's room", () => {
    expect(noRoom(23, 1)).toBe(false);
    expect(noRoom(500, 0.6)).toBe(false);
    expect(noRoom(24, 1)).toBe(true);
  });

  it("has room of its own for who is signed in, and for what a moderator has to look at", () => {
    const cookie = "a=b; sc_session=x";
    for (const url of ["/api/auth/me", "/api/moderation", "/api/moderation?x=1", "/api/moderation/roles?username=a"]) expect([forMember(url, cookie), forMember(url)], url).toEqual([true, false]);
    for (const url of ["/api/posts", "/api/news", "/api/auth/logout"]) expect(forMember(url, cookie), url).toBe(false);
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

    it("never turns away what somebody sends us", async () => {
      const until = Date.now() + 800;
      const seen: number[] = [];
      const ask = async (method: string) => {
        while (Date.now() < until) {
          const res = await fetch(`${base}/api/posts`, { method });
          await res.arrayBuffer();
          if (method !== "GET") seen.push(res.status);
        }
      };
      await Promise.all([...Array.from({ length: 60 }, () => ask("GET")), ask("POST"), ask("DELETE")]);
      expect(new Set(seen)).toEqual(new Set([200]));
    });

    /** Many at once for a second: what each of them got. */
    const rush = async (asks: { path: string; cookie?: string; many: number }[]) => {
      const until = Date.now() + 1_200;
      return Promise.all(
        asks.map(async ({ path, cookie, many }) => {
          const got = new Set<number>();
          const ask = async () => {
            while (Date.now() < until) {
              const res = await fetch(base + path, { headers: cookie ? { cookie } : {} });
              await res.arrayBuffer();
              got.add(res.status);
              if (res.status === 503) await new Promise((r) => setTimeout(r, 50));
            }
          };
          await Promise.all(Array.from({ length: many }, ask));
          return [...got].sort();
        }),
      );
    };

    it("knows who is signed in through a rush of visitors, but not for whoever sends such a cookie without end", async () => {
      const cookie = "sc_session=x";
      expect(await rush([{ path: "/api/posts", many: 200 }, { path: "/api/auth/me", cookie, many: 3 }, { path: "/api/moderation", cookie, many: 1 }])).toEqual([[200, 503], [200], [200]]);
      expect(await rush([{ path: "/api/auth/me", cookie, many: 80 }, { path: "/api/alerts", many: 4 }])).toEqual([[200, 503], [200]]);
    });

    it("refuses news and place searches, but not the reports beside them", async () => {
      const [news, places, reports] = await rush([{ path: "/api/news", many: 60 }, { path: "/api/places?q=norman", many: 40 }, { path: "/api/posts?sort=nearby&lat=35&lon=-97", many: 30 }]);
      expect(reports).toEqual([200]);
      expect([news, places].every((got) => got!.includes(503))).toBe(true);
    });

    it("turns place searches away before any warning, or the outlines that keep a position on the phone", async () => {
      expect(await rush([{ path: "/api/places?q=norman", many: 80 }, { path: "/api/alerts", many: 4 }, { path: "/api/places/names?square=1", many: 2 }])).toEqual([[200, 503], [200], [200]]);
    });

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
      await Promise.all([...Array.from({ length: 200 }, () => ask("/api/posts", seen.posts)), ...Array.from({ length: 4 }, () => ask("/api/alerts", seen.alerts))]);
      expect(new Set(seen.alerts)).toEqual(new Set([200]));
      expect(new Set(seen.posts)).toEqual(new Set([200, 503]));
    });
  });
});
