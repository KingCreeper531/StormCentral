import { readdirSync, readFileSync } from "node:fs";
import { createServer, get, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";
import { HttpError } from "../api/http";
import type { Feed } from "../feeds/types";
import { EDGE_HEADER, edgeHeaders } from "./edge-cache";
import { neverKeepErrors } from "./edge-errors";
import { feedRoute } from "./feed-route";
import { cachedJsonResponse } from "./respond";

/** The feeds Cloudflare may show past their lifetime, and for how long. Danger is never among them. */
const ALLOWED = { "/api/news": 1800, "/api/space-weather": 900, "/api/webcams": 1800, "/api/climate": 604_800 };

/** Every address under /api, from the folders in src/app/api. */
const ROUTES = readdirSync(path.resolve(import.meta.dirname, "../../app/api"), { recursive: true, encoding: "utf8" })
  .filter((f) => path.basename(f) === "route.ts")
  .map((f) => "/api/" + path.dirname(f).split(path.sep).join("/"));

const ask = (address: string, headers: Record<string, string> = {}) => new Request(`https://app.test${address}`, { headers });

describe("feeds shown past their lifetime", () => {
  it("are only these, for this long", () => {
    const found: Record<string, number> = {};
    for (const route of ROUTES) {
      const value = edgeHeaders(route, 600)[EDGE_HEADER];
      if (value) found[route] = Number(/stale-while-revalidate=(\d+)/.exec(value)![1]);
    }
    expect(ROUTES.length).toBeGreaterThan(50);
    expect(found).toEqual(ALLOWED);
  });

  it("are the only ones a browser may show past it too", () => {
    const old = ROUTES.filter((route) => /stale/.test(cachedJsonResponse(ask(route), { a: 1 }, 600).headers.get("Cache-Control")!));
    expect(old.sort()).toEqual(Object.keys(ALLOWED).sort());
  });

  it("carry Cloudflare's header beside the one everyone else reads, with a 304 too", () => {
    const first = cachedJsonResponse(ask("/api/news?x=1"), { a: 1 }, 600);
    const again = cachedJsonResponse(ask("/api/news", { "If-None-Match": first.headers.get("ETag")! }), { a: 1 }, 600);
    expect([first.status, again.status]).toEqual([200, 304]);
    for (const res of [first, again]) {
      // With s-maxage in it, Cloudflare would make people wait again.
      expect(res.headers.get(EDGE_HEADER)).toBe("public, max-age=600, stale-while-revalidate=1800, stale-if-error=1800");
      expect(res.headers.get("Cache-Control")).toBe("public, max-age=60, s-maxage=600, stale-while-revalidate=1200");
    }
  });

  it("leave a feed for danger, a new feed and any other address out, in a browser as well", () => {
    for (const address of ["/api/alerts", "/api/hazards", "/api/storm-cells", "/api/storm-eta", "/api/lightning", "/api/something-new", "/api/news/", "/api/%6eews"]) {
      const res = cachedJsonResponse(ask(address), { a: 1 }, 120);
      expect(res.headers.get(EDGE_HEADER)).toBeNull();
      expect(res.headers.get("Cache-Control")).toBe("public, max-age=60, s-maxage=120");
    }
  });

  it("don't let an error be kept", async () => {
    for (const err of [new Error("down"), new HttpError("lat/lon required", 400)]) {
      const feed: Feed = { path: "/api/news", maxAge: 600, load: () => Promise.reject(err) };
      const res = await feedRoute(feed)(ask("/api/news"));
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.headers.get(EDGE_HEADER)).toBeNull();
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    }
  });
});

/** Whether a request with these headers gets a rule's headers, as Next.js decides it: a value has to match in full. */
const applies = (rule: { has?: readonly { key?: string; value?: string }[]; missing?: readonly { key?: string }[] }, sent: Record<string, string>) =>
  (rule.has ?? []).every((h) => h.key! in sent && (h.value === undefined || new RegExp(`^${h.value}$`).test(sent[h.key!]!))) && (rule.missing ?? []).every((m) => !(m.key! in sent));

describe("the page", () => {
  const rules = async () => (await nextConfig.headers!()).filter((r) => r.source === "/");
  const valueOf = (rule: Awaited<ReturnType<typeof rules>>[number], key: string) => rule.headers.find((h) => h.key === key)?.value;

  it("may be kept by Cloudflare, while browsers always ask", async () => {
    const page = (await rules()).find((r) => r.missing?.some((m) => m.type === "header" && m.key === "rsc"))!;
    expect(valueOf(page, "Cache-Control")).toBe("public, max-age=0, must-revalidate");
    expect(valueOf(page, EDGE_HEADER)).toMatch(/^public, max-age=60, stale-while-revalidate=\d+, stale-if-error=\d+$/);
  });

  it("stands in for a server that is gone for an hour, at once and not only after an error, and no longer", async () => {
    // Without our server the app still has the place's warnings. Its files are kept for three days (vps/app-deploy.sh).
    const page = (await rules()).find((r) => r.missing)!;
    const seconds = (name: string) => Number(new RegExp(`(?:^|[ ,])${name}=(\\d+)`).exec(valueOf(page, EDGE_HEADER)!)![1]);
    expect([seconds("max-age"), seconds("stale-while-revalidate")]).toEqual([60, 3600]);
    expect(seconds("stale-if-error")).toBe(0);
  });

  it("is private when its data is asked for, and nothing else sets its headers", async () => {
    const all = await rules();
    const page = all.find((r) => r.missing)!;
    // The two prefetch headers get a piece of the data without `rsc` too.
    const asks = page.missing!.map((m) => m.key);
    expect(asks).toEqual(expect.arrayContaining(["rsc", "next-router-prefetch", "next-router-segment-prefetch"]));
    expect(all).toHaveLength(1 + asks.length);
    for (const key of asks) {
      const data = all.find((r) => r.has?.length === 1 && r.has[0]!.type === "header" && r.has[0]!.key === key)!;
      expect(valueOf(data, "Cache-Control")).toMatch(/^private,/);
      expect(valueOf(data, EDGE_HEADER)).toBeUndefined();
    }
  });
});

describe("the files of who lives where", () => {
  it("may be kept for a year, as their names change with their contents, and end in what Cloudflare keeps by itself", async () => {
    const rule = (await nextConfig.headers!()).find((r) => r.source.startsWith("/places/"))!;
    expect(rule.headers).toEqual([{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }]);
    // developers.cloudflare.com/cache/concepts/default-cache-behavior: .bin is on the list, .json isn't.
    expect(readFileSync(path.resolve(import.meta.dirname, "../places/load.ts"), "utf8")).toContain("${sum}.bin`");
  });
});

describe("a main screen asked for ahead", () => {
  it("may be kept only when its data is properly asked for, at the front page too", async () => {
    const all = (await nextConfig.headers!()).filter((r) => r.source === "/" || r.source.startsWith("/:screen("));
    const kept = (sent: Record<string, string>) => {
      const got = all.filter((r) => applies(r, sent)).flatMap((r) => r.headers);
      return [got.some((h) => h.key === EDGE_HEADER), got.findLast((h) => h.key === "Cache-Control")?.value.startsWith("private")];
    };
    expect(kept({ rsc: "1", "next-router-prefetch": "1", "next-router-segment-prefetch": "/_tree", "next-url": "/" })).toEqual([true, true]);
    // Sent twice, `rsc` arrives as one value, which Next.js doesn't take for a question about data.
    for (const rsc of ["1, x", "x, 1", "1, 1", "0"]) expect(kept({ rsc, "next-router-prefetch": "1" }), rsc).toEqual([false, true]);
    expect(kept({ "next-router-prefetch": "1" })).toEqual([false, true]);
    expect(kept({ rsc: "1" })).toEqual([false, true]);
    expect(kept({})).toEqual([true, false]); // the page itself
  });
});

describe("neverKeepErrors", () => {
  it("takes Cloudflare's header off everything but the page itself and a 304", async () => {
    neverKeepErrors();
    const server = createServer((req, res) => {
      const [, how, status] = req.url!.split("/");
      res.setHeader("Content-Type", how === "piece" ? "text/x-component" : "text/html; charset=utf-8");
      res.setHeader("Cache-Control", how === "file" ? "public, max-age=31536000, immutable" : "public, max-age=0");
      res.setHeader(EDGE_HEADER, "public, max-age=60");
      res.setHeader("X-Other", "stays");
      if (how === "written") res.writeHead(Number(status), "Said so", { "X-More": "1" });
      else res.statusCode = Number(status);
      res.end();
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    const headersOf = (address: string, headers: Record<string, string> = {}) =>
      new Promise<IncomingHttpHeaders>((done, fail) => {
        get({ port, host: "127.0.0.1", path: address, headers, agent: false }, (res) => {
          res.resume();
          done(res.headers);
        }).on("error", fail);
      });
    try {
      for (const how of ["written", "set"]) {
        for (const status of [200, 304]) expect(await headersOf(`/${how}/${status}`)).toHaveProperty([EDGE_HEADER.toLowerCase()], "public, max-age=60");
        for (const status of [307, 400, 404, 405, 500, 503]) {
          const headers = await headersOf(`/${how}/${status}`);
          expect(headers).not.toHaveProperty([EDGE_HEADER.toLowerCase()]);
          expect(headers["x-other"]).toBe("stays");
          expect(headers["cache-control"]).toBe("public, max-age=0");
        }
      }
      // A file that never changes, and the same address when it can't be read.
      for (const status of [200, 206, 304]) expect((await headersOf(`/file/${status}`))["cache-control"]).toContain("immutable");
      for (const status of [400, 404, 416, 500]) expect((await headersOf(`/file/${status}`))["cache-control"]).toBe("no-store");
      // A piece of the data for someone who didn't ask for data would be kept as the page.
      const stray = await headersOf("/piece/200", { "next-router-prefetch": "1", "next-router-segment-prefetch": "/_tree" });
      expect(stray).not.toHaveProperty([EDGE_HEADER.toLowerCase()]);
      expect(stray["cache-control"]).toBe("private, no-store");
      expect(await headersOf("/piece/200", { rsc: "1, x" })).not.toHaveProperty([EDGE_HEADER.toLowerCase()]);
      expect(await headersOf("/piece/200", { rsc: "1" })).toHaveProperty([EDGE_HEADER.toLowerCase()], "public, max-age=60");
    } finally {
      server.close();
    }
  });
});
