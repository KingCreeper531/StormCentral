import { beforeEach, expect, it, vi } from "vitest";

const NWS = "api.weather.gov";
const ALERTS = "/alerts/active";
const MIN = 60_000;
const T = 1_000_000;
let w: typeof import("./weather-service");
beforeEach(async () => {
  delete (globalThis as { __stormcentralWeather?: unknown }).__stormcentralWeather;
  vi.resetModules();
  w = await import("./weather-service");
});

it("is silent after five minutes without one answer, and answers again with the first", () => {
  for (let min = 0; min < 5; min++) {
    w.noteAnswer(NWS, min % 2 ? 503 : null, ALERTS, T + min * MIN);
    expect(w.weatherServiceState(T + min * MIN)).toBe("answering");
  }
  expect(w.weatherServiceState(T + 5 * MIN)).toBe("silent");
  // Nobody has asked for a while: nothing is known.
  expect(w.weatherServiceState(T + 10 * MIN)).toBe("answering");
  w.noteAnswer(NWS, null, ALERTS, T + 11 * MIN);
  expect(w.weatherServiceState(T + 11 * MIN)).toBe("silent");
  w.noteAnswer(NWS, 404, ALERTS, T + 12 * MIN);
  expect(w.weatherServiceState(T + 12 * MIN)).toBe("answering");
});

it("refuses when it has said so a few times within five minutes, whatever other services say", () => {
  w.noteAnswer(NWS, 429, ALERTS, T);
  for (let i = 0; i < 9; i++) w.noteAnswer("example.test", 429, ALERTS, T);
  w.noteAnswer(NWS, 403, ALERTS, T + MIN);
  expect(w.weatherServiceState(T + MIN)).toBe("answering");
  w.noteAnswer(NWS, 429, ALERTS, T + 2 * MIN);
  expect(w.weatherServiceState(T + 2 * MIN)).toBe("refusing");
  expect(w.weatherServiceState(T + 6 * MIN)).toBe("answering");
});

it("is silent when only its alerts have errors, whatever else it still answers", () => {
  for (let min = 0; min <= 5; min++) {
    w.noteAnswer(NWS, 502, ALERTS, T + min * MIN);
    w.noteAnswer(NWS, 200, "/points/42.36,-71.06", T + min * MIN + 1);
  }
  expect(w.weatherServiceState(T + 5 * MIN)).toBe("silent");
  // And no other question's failure says so of the alerts.
  w.noteAnswer(NWS, 200, ALERTS, T + 6 * MIN);
  for (let min = 6; min <= 12; min++) w.noteAnswer(NWS, 503, "/gridpoints/BOX/71,90", T + min * MIN + 1);
  expect(w.weatherServiceState(T + 12 * MIN)).toBe("answering");
});
