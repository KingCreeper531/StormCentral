import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../src/lib/api/http";
import { getJson, threeTries } from "./source";

const NOW = [0, 0];

describe("the Shorts' source data", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("tries again after a dropped connection", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const run = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockRejectedValueOnce(new HttpError("503", 503)).mockResolvedValue("snow");
    await expect(threeTries("x", run, NOW)).resolves.toBe("snow");
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("gives up after three, saying what failed and why", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const run = vi.fn().mockRejectedValue(new TypeError("fetch failed", { cause: new Error("read ECONNRESET") }));
    await expect(threeTries("https://api.weather.gov/x", run, NOW)).rejects.toThrow("https://api.weather.gov/x: fetch failed: read ECONNRESET");
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("doesn't ask again for something that isn't there", async () => {
    const fetched = vi.fn(async () => new Response("", { status: 404 }));
    vi.stubGlobal("fetch", fetched);
    await expect(getJson({} as never, "a.json", "https://api.weather.gov/x")).rejects.toThrow("https://api.weather.gov/x: 404");
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
