import { afterEach, beforeEach, expect, it, vi } from "vitest";

const get = vi.hoisted(() => vi.fn());
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => true }, CapacitorHttp: { get } }));

import { cached } from "../feeds/cache";
import { nativeTextTransport, nativeTransport } from "./upstream-transport";

const URL_ = "https://api.weather.gov/alerts/active?point=35.2,-97.4";
const ask = () => cached("upstream-transport.test", 60_000, () => nativeTransport(URL_, { headers: {}, timeoutMs: 12_000 }));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  get.mockReset();
});

it("gives up on an answer that only trickles in, and the next question for the place is a new one", async () => {
  get.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce({ status: 200, headers: {}, data: '{"features":[1]}' });
  const first = expect(ask()).rejects.toMatchObject({ name: "TimeoutError" });
  // Within the time a slow one gets, whoever asks waits for the same.
  await vi.advanceTimersByTimeAsync(23_000);
  const second = expect(ask()).rejects.toMatchObject({ name: "TimeoutError" });
  expect(get).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(2_000);
  await Promise.all([first, second]);
  await expect(ask()).resolves.toEqual({ features: [1] });
  expect(get).toHaveBeenCalledTimes(2);
});

it("takes a slow answer that comes in time, and leaves no timer behind", async () => {
  get.mockImplementationOnce(() => new Promise((ok) => setTimeout(() => ok({ status: 200, headers: {}, data: "42001 1.5" }), 20_000)));
  const text = nativeTextTransport("https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt", { headers: {}, timeoutMs: 12_000 });
  await vi.advanceTimersByTimeAsync(20_000);
  await expect(text).resolves.toBe("42001 1.5");
  expect(vi.getTimerCount()).toBe(0);
});
