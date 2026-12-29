import { expect, it } from "vitest";
import type { WeatherAlert } from "@/lib/api/types";
import { topWarning } from "@/lib/native/tray-words";

const NOW = Date.UTC(2026, 11, 24, 4);
const alert = (event: string, rank: number, ...tags: string[]) => ({ id: event, event, rank, tags, expires: new Date(NOW + 3_600_000).toISOString(), ends: null }) as unknown as WeatherAlert;

it("names a tornado that is there first, then an emergency, then a tornado warning", () => {
  const top = (...alerts: WeatherAlert[]) => topWarning(alerts, NOW)?.alert.event;
  const flood = alert("Flash Flood Warning", 99, "FLASH FLOOD EMERGENCY");
  expect(top(flood, alert("Tornado Warning", 90, "OBSERVED"))).toBe("Tornado Warning");
  expect(top(flood, alert("Tornado Warning", 90))).toBe("Flash Flood Warning");
  expect(top(alert("Hurricane Warning", 95), alert("Tornado Warning", 90))).toBe("Tornado Warning");
});

it("names an order to leave before a blizzard, and is red for what is red on the page", () => {
  const top = (...alerts: WeatherAlert[]) => topWarning(alerts, NOW);
  expect(top(alert("Blizzard Warning", 88), alert("Evacuation Immediate", 52))).toMatchObject({ alert: { event: "Evacuation Immediate" }, badge: "orange" });
  expect(top(alert("Hurricane Warning", 135, "PDS"), alert("Tornado Warning", 120))?.badge).toBe("red");
});
