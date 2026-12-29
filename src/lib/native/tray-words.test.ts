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
