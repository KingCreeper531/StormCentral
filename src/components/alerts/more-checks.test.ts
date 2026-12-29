import { QueryClient } from "@tanstack/react-query";
import { expect, it } from "vitest";
import { TOO_OLD_MS } from "@/hooks/use-world-warnings";
import { setClock } from "@/lib/feeds/true-time";
import { HELD_MS, heldAbroad } from "./more-checks";

it("goes by another country's list as long as the pages do, for that place alone", () => {
  expect(HELD_MS).toBe(TOO_OLD_MS);
  const now = Date.parse("2026-06-24T17:00:00Z");
  setClock(0, true);
  const berlin = { lat: 52.52, lon: 13.4050001 };
  const held = (min: number, o: object = {}) => {
    const client = new QueryClient();
    client.setQueryData(["world", "place", "52.520", "13.405"], { warnings: [{ id: "a", danger: "wind", severity: "Severe", level: { word: "Red", step: 3, color: "" }, names: {}, begins: null, ends: null, sent: "", ...o }] }, { updatedAt: now - min * 60_000 });
    return client;
  };
  expect(heldAbroad(held(2), berlin, now)).toHaveLength(1);
  expect(heldAbroad(held(16), berlin, now)).toEqual([]);
  expect(heldAbroad(held(2, { near: true }), berlin, now)).toEqual([]);
  expect(heldAbroad(held(2), { lat: 48.1, lon: 11.6 }, now)).toEqual([]);
  expect(heldAbroad(new QueryClient(), berlin, now)).toEqual([]);
  setClock(0, false);
});
