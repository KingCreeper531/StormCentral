import { describe, expect, it, vi } from "vitest";
import { HttpError } from "./api/http-error";
import { europeModels, keptEurope, MOST_A_DAY, pauseEurope, type KeyValue } from "./eu-models";

const HOUR = 3_600_000;
const now = Date.parse("2026-12-24T09:00:00Z");
const memory = (): KeyValue => {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
};
const models = (v: number) => ({ time: [0], temps: [[v], [v], [v]] });
const daily = new HttpError("Daily API request limit exceeded. Please try again tomorrow.", 429);
const minutely = new HttpError("Minutely API request limit exceeded. Please try again in one minute.", 429);

describe("asking for Europe's models as seldom as possible", () => {
  it("an ordinary day: 20 looks at five places cost one request per place and hour", async () => {
    const store = memory();
    const ask = vi.fn(async () => models(1));
    // Two looks within ten minutes, ten times in the day.
    for (let look = 0; look < 20; look++) {
      const at = now - 9 * HOUR + Math.floor(look / 2) * 1.5 * HOUR + (look % 2) * 600_000;
      for (let place = 0; place < 5; place++) await europeModels(store, 48 + place, 11, ask, at);
    }
    expect(ask).toHaveBeenCalledTimes(50);
  });

  it("a page left open for a day with five places watched every five minutes asks once an hour for each", async () => {
    const store = memory();
    const ask = vi.fn(async () => models(1));
    const day = Date.parse("2026-12-24T00:00:00Z");
    for (let m = 0; m < 24 * 60; m += 5) for (let place = 0; place < 5; place++) await europeModels(store, 48 + place, 11, ask, day + m * 60_000);
    expect(ask).toHaveBeenCalledTimes(120);
  });

  it("stops at the day's ceiling, and starts again the next day", async () => {
    const store = memory();
    const ask = vi.fn(async () => models(1));
    for (let i = 0; i < MOST_A_DAY + 40; i++) await europeModels(store, 40 + i / 20, 11, ask, now);
    expect(ask).toHaveBeenCalledTimes(MOST_A_DAY);
    await europeModels(store, 30, 11, ask, now + 24 * HOUR);
    expect(ask).toHaveBeenCalledTimes(MOST_A_DAY + 1);
  });

  it("a refusal keeps the last answer on the page and asks no more until the count starts again", async () => {
    const store = memory();
    await europeModels(store, 48, 11, async () => models(7), now);
    const refused = vi.fn(async () => Promise.reject(daily));
    expect(await europeModels(store, 48, 11, refused, now + 2 * HOUR)).toEqual(models(7));
    expect(await europeModels(store, 48, 11, refused, now + 8 * HOUR)).toEqual(models(7));
    expect(refused).toHaveBeenCalledTimes(1);
    const again = vi.fn(async () => models(8));
    expect(await europeModels(store, 48, 11, again, Date.parse("2026-12-25T00:05:00Z"))).toEqual(models(8));
  });

  it("goes first when the forecast itself is refused", async () => {
    const store = memory();
    pauseEurope(store, minutely, now);
    const ask = vi.fn(async () => models(1));
    expect(await europeModels(store, 48, 11, ask, now + 30 * 60_000)).toBeNull();
    expect(ask).not.toHaveBeenCalled();
    await europeModels(store, 48, 11, ask, now + 61 * 60_000);
    expect(ask).toHaveBeenCalledTimes(1);
    pauseEurope(memory(), new HttpError("busy", 503), now);
  });

  it("doesn't use an answer over twelve hours old, nor trip over damaged storage", async () => {
    const store = memory();
    await europeModels(store, 48, 11, async () => models(7), now);
    expect(keptEurope(store, 48, 11, now + 11 * HOUR)?.models).toEqual(models(7));
    expect(keptEurope(store, 48, 11, now + 13 * HOUR)).toBeNull();
    store.set("europe-models", "{oops");
    expect(await europeModels(store, 48, 11, async () => models(9), now)).toEqual(models(9));
  });
});
