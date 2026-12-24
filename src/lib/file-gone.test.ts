import { afterEach, describe, expect, it, vi } from "vitest";
import { fileGone } from "./file-gone";

const failed = new Error("Failed to load chunk /_next/static/chunks/0a-b_c.js?dpl=1 from module 123");
const answers = (answer: () => Promise<Response>) => {
  const ask = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(answer);
  vi.stubGlobal("fetch", ask);
  return ask;
};
afterEach(() => vi.unstubAllGlobals());

describe("fileGone", () => {
  it("is true only when the server says it hasn't got the file", async () => {
    const ask = answers(async () => new Response(null, { status: 404 }));
    expect(await fileGone(failed)).toBe(true);
    expect(ask.mock.calls[0]![0]).toBe("/_next/static/chunks/0a-b_c.js?dpl=1");
    for (const status of [200, 500, 502, 503]) {
      answers(async () => new Response(null, { status }));
      expect(await fileGone(failed)).toBe(false);
    }
  });

  it("isn't sure without a connection, or when it isn't about a file", async () => {
    answers(() => Promise.reject(new TypeError("Failed to fetch")));
    expect(await fileGone(failed)).toBe(false);
    const ask = answers(async () => new Response(null, { status: 404 }));
    expect(await fileGone(new Error("something else"))).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });
});
