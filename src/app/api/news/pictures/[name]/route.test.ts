import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const webp = (size = 64) => {
  const b = new Uint8Array(size);
  b.set(new TextEncoder().encode("RIFF"), 0);
  b.set(new TextEncoder().encode("WEBPVP8 "), 8);
  return b;
};
const get = (name: string) => GET(new Request(`https://storm.test/api/news/pictures/${name}`), { params: Promise.resolve({ name }) });
const upstream = (answer: () => Promise<Response>) => {
  const fetched = vi.fn(answer);
  vi.stubGlobal("fetch", fetched);
  return fetched;
};
afterEach(() => vi.unstubAllGlobals());

describe("/api/news/pictures/[name]", () => {
  it("hands out a story's picture, kept for good because its name never means another one", async () => {
    const fetched = upstream(async () => new Response(webp()));
    const res = await get("spc-day1-a1b2c3-large.webp");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("cache-control")).toMatch(/max-age=\d{7,}.*immutable/);
    expect(fetched.mock.calls[0]![0 as never]).toBe("https://raw.githubusercontent.com/KingCreeper531/StormCentral/stories-data/pictures/spc-day1-a1b2c3-large.webp");
  });

  it("asks for nothing but our own pictures", async () => {
    const fetched = upstream(async () => new Response(webp()));
    for (const name of ["../stories.json", "a-large.png", "a.webp", "a-huge.webp", "A-large.webp", "a%2F..-large.webp", `${"a".repeat(200)}-large.webp`]) expect((await get(name)).status, name).toBe(404);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("says so when there's none, for a short time only: a new one may be on its way", async () => {
    upstream(async () => new Response("404: Not Found", { status: 404 }));
    const res = await get("gone-small.webp");
    expect(res.status).toBe(404);
    expect(res.headers.get("cache-control")).toMatch(/max-age=60$/);
  });

  it("never passes on anything that isn't a picture, or a failure as one", async () => {
    upstream(async () => new Response("<html><script>alert(1)</script></html>"));
    expect((await get("page-large.webp")).status).toBe(502);
    upstream(async () => new Response(webp(2_000_001)));
    expect((await get("big-large.webp")).status).toBe(502);
    upstream(async () => Promise.reject(new Error("down")));
    const res = await get("down-large.webp");
    expect(res.status).toBe(502);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
