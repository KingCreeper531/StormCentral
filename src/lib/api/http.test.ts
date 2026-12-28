import { describe, expect, it, vi } from "vitest";
import { getJson, HttpError, isTransient, retryDelay, retryOnce, whyFailed } from "./http";
import { SHELL } from "../i18n/es/shell";

describe("isTransient", () => {
  it("retries busy servers, rate limits and dropped connections", () => {
    expect(isTransient(new HttpError("Service is overloaded", 503))).toBe(true);
    expect(isTransient(new HttpError("Too many concurrent requests", 429))).toBe(true);
    expect(isTransient(new HttpError("Bad gateway", 502))).toBe(true);
    expect(isTransient(new TypeError("Failed to fetch"))).toBe(true);
  });

  it("doesn't retry requests that can't succeed", () => {
    expect(isTransient(new HttpError("Bad request", 400))).toBe(false);
    expect(isTransient(new HttpError("Not found", 404))).toBe(false);
  });

  it("doesn't retry a limit that is used up for the hour or the day", () => {
    expect(isTransient(new HttpError("Daily API request limit exceeded. Please try again tomorrow.", 429))).toBe(false);
    expect(isTransient(new HttpError("Hourly API request limit exceeded. Please try again in the next hour.", 429))).toBe(false);
    expect(isTransient(new HttpError("Too Many Requests", 429, undefined, 13_377))).toBe(false);
    expect(isTransient(new HttpError("Minutely API request limit exceeded. Please try again in one minute.", 429))).toBe(true);
    expect(isTransient(new HttpError("Too Many Requests", 429, undefined, 5))).toBe(true);
  });
});

describe("retryDelay", () => {
  it("backs off to at most about 30 seconds", () => {
    expect(retryDelay(0)).toBeGreaterThanOrEqual(750);
    expect(retryDelay(0)).toBeLessThanOrEqual(1250);
    expect(retryDelay(10)).toBeLessThanOrEqual(37_500);
  });
});

describe("retryOnce", () => {
  const timeout = () => Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });

  it("tries a dropped connection or a busy server once more", async () => {
    const run = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce("ok");
    await expect(retryOnce(run, 0)).resolves.toBe("ok");
    const busy = vi.fn().mockRejectedValueOnce(new HttpError("Upstream 503", 503)).mockResolvedValueOnce("ok");
    await expect(retryOnce(busy, 0)).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("gives up after the second failure, and doesn't retry a timeout or a 404", async () => {
    const down = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    await expect(retryOnce(down, 0)).rejects.toThrow("fetch failed");
    expect(down).toHaveBeenCalledTimes(2);
    const slow = vi.fn().mockRejectedValue(timeout());
    await expect(retryOnce(slow, 0)).rejects.toThrow("timeout");
    expect(slow).toHaveBeenCalledTimes(1);
    const missing = vi.fn().mockRejectedValue(new HttpError("Upstream 404", 404));
    await expect(retryOnce(missing, 0)).rejects.toThrow("404");
    expect(missing).toHaveBeenCalledTimes(1);
  });
});

describe("whyFailed", () => {
  it("never shows what the browser or another service said, and has Spanish words for all it says", () => {
    const said = [
      new TypeError("Failed to fetch"),
      Object.assign(new Error("signal timed out"), { name: "TimeoutError" }),
      new HttpError("Upstream 403 for services.swpc.noaa.gov", 403),
      new HttpError("502 Bad Gateway", 502),
      new HttpError("Daily API request limit exceeded. Please try again tomorrow.", 429),
      new HttpError("Minutely API request limit exceeded. Please try again in one minute.", 429),
      "nothing",
    ].map(whyFailed);
    expect(said.join(" ")).not.toMatch(/fetch|signal|Upstream|502|API/);
    expect(said[0]).toMatch(/connection/);
    expect(said[5]).toMatch(/in a minute/);
    for (const s of said) expect(SHELL, s).toHaveProperty([s]);
  });

  it("keeps a sentence of our own", () => {
    const busy = "The river gauge service is busy. Try again in a few minutes.";
    expect(whyFailed(new HttpError(busy, 429))).toBe(busy);
  });
});

describe("our server", () => {
  it("is asked for the national warnings in just the words that have a way of their own (vps/setup.sh)", async () => {
    const fetched = vi.fn<(url: string) => Promise<Response>>(async () => Response.json({ alerts: [] }));
    vi.stubGlobal("fetch", fetched);
    await getJson("/api/alerts?scope=national&now=1");
    await getJson("/api/alerts?lat=35.2&lon=-97.4&now=1");
    vi.unstubAllGlobals();
    expect(fetched.mock.calls.map(([url]) => url)).toEqual(["/api/alerts?scope=national", "/api/alerts?lat=35.2&lon=-97.4"]);
  });
});
