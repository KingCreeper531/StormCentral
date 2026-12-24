import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { sendPacked } from "./packed";
import { cachedJsonResponse, jsonResponse, packedJsonResponse } from "./respond";

const req = (etag?: string) => new Request("https://x/api/hazards", { headers: etag ? { "If-None-Match": etag } : {} });

describe("cachedJsonResponse", () => {
  it("sends the JSON with CDN caching and an ETag", async () => {
    const res = cachedJsonResponse(req(), { a: 1 }, 120);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=60, s-maxage=120");
    expect(res.headers.get("ETag")).toMatch(/^"[\w-]+"$/);
    expect(await res.json()).toEqual({ a: 1 });
  });

  it("doesn't let a browser reuse an answer past its lifetime: each poll would get the one before", () => {
    for (const age of [5, 15, 60, 180, 900]) {
      const lifetime = `public, max-age=${Math.min(age, 60)}, s-maxage=${age}`;
      expect(cachedJsonResponse(req(), { a: 1 }, age).headers.get("Cache-Control")).toBe(lifetime);
      expect(jsonResponse({ a: 1 }, age).headers.get("Cache-Control")).toBe(lifetime);
    }
  });

  it("lets it reuse what is settled, like the past or an address, while it asks again", () => {
    expect(cachedJsonResponse(req(), { a: 1 }, 86_400).headers.get("Cache-Control")).toBe("public, max-age=60, s-maxage=86400, stale-while-revalidate=172800");
  });

  it("answers an unchanged poll with an empty 304, weak or strong", async () => {
    const etag = cachedJsonResponse(req(), { a: 1 }, 60).headers.get("ETag")!;
    for (const sent of [etag, `W/${etag}`, `"other", ${etag}`]) {
      const res = cachedJsonResponse(req(sent), { a: 1 }, 60);
      expect(res.status).toBe(304);
      expect(await res.text()).toBe("");
      expect(res.headers.get("ETag")).toBe(etag);
    }
    expect(cachedJsonResponse(req(etag), { a: 2 }, 60).status).toBe(200);
  });

  it("writes an unchanged answer out only once", () => {
    let reads = 0;
    const data = {
      get a() {
        return ++reads;
      },
    };
    const first = cachedJsonResponse(req(), data, 60).headers.get("ETag");
    expect(cachedJsonResponse(req(), data, 60).headers.get("ETag")).toBe(first);
    expect(reads).toBe(1);
  });
});

describe("packedJsonResponse", () => {
  beforeAll(sendPacked);
  const big = { alerts: Array.from({ length: 200 }, (_, id) => ({ id, event: "Tornado Warning" })) };
  const ask = (encodings?: string, etag?: string) => new Request("https://x/api/hazards", { headers: { ...(encodings && { "Accept-Encoding": encodings }), ...(etag && { "If-None-Match": etag }) } });
  const bytes = async (res: Response) => new Uint8Array(await res.arrayBuffer());

  it("compresses an answer once for everybody", async () => {
    const [a, b] = await Promise.all([packedJsonResponse(ask("gzip, br"), big, 15), packedJsonResponse(ask("br"), big, 15)]);
    expect([a.headers.get("X-Packed"), a.headers.get("Vary"), a.headers.get("Content-Type")]).toEqual(["br", "Accept-Encoding", "application/json"]);
    expect(a.headers.get("Cache-Control")).toBe("public, max-age=15, s-maxage=15");
    expect(JSON.parse(brotliDecompressSync(await bytes(a)).toString())).toEqual(big);
    expect(await bytes(b)).toHaveLength((await bytes(await packedJsonResponse(ask("br"), big, 15))).length);
  });

  it("only in a way the browser takes", async () => {
    const zipped = await packedJsonResponse(ask("gzip, br;q=0"), big, 15);
    expect(zipped.headers.get("X-Packed")).toBe("gzip");
    expect(JSON.parse(gunzipSync(await bytes(zipped)).toString())).toEqual(big);
    const plain = await packedJsonResponse(ask(), big, 15);
    expect([plain.headers.get("X-Packed"), plain.headers.get("Vary")]).toEqual([null, "Accept-Encoding"]);
    expect(await plain.json()).toEqual(big);
    expect((await packedJsonResponse(ask("br"), { a: 1 }, 15)).headers.get("X-Packed")).toBeNull();
  });

  it("still answers an unchanged poll with an empty 304", async () => {
    const etag = (await packedJsonResponse(ask("br"), big, 15)).headers.get("ETag")!;
    const res = await packedJsonResponse(ask("br", etag), big, 15);
    expect([res.status, await res.text(), res.headers.get("X-Packed")]).toEqual([304, "", null]);
  });
});
