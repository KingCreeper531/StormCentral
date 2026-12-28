import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Nobody is asked from here.
vi.mock("./helper", () => ({ keptHelper: () => ({ ask: () => new Promise(() => {}), stop() {} }) }));
import { GET } from "@/app/api/world-warnings/route";
import { cachedJsonResponse } from "../respond";
import type { WorldWarning } from "../../world/types";
import { put } from "./keep";

/** With everything at its limits. Of this process's own work, not by the clock: on a busy computer that one counts what others do. */
const US_WAITS_MS = 250;
const worked = () => {
  const { user, system } = process.cpuUsage();
  return (user + system) / 1000;
};

it("however many ask about places abroad at once, under the largest outlines there can be, a US warning doesn't wait", async () => {
  // As much as is ever kept of a source (gather.ts): 600,000 corners, all of it over all of the places.
  const [outlines, corners] = [15, 40_000];
  const ring = (i: number) => Float32Array.from({ length: corners * 2 }, (_, n) => {
    const turn = (2 * Math.PI * (n >> 1)) / (corners - 1);
    return n % 2 ? 51 + (3 + i / 100) * Math.sin(turn) : 10 + (4 + i / 100) * Math.cos(turn);
  });
  const now = Date.now();
  const warnings = Array.from({ length: outlines }, (_, i): WorldWarning => ({
    id: `de:${i}`, source: "de", danger: "wind", level: null, severity: "Minor", urgency: "Immediate", certainty: "Likely", asks: [], sent: new Date(now).toISOString(), begins: null, ends: null, where: [], area: { by: "drawn", geometry: null as never }, names: { de: "WINDBÖEN" }, url: null,
  }));
  put("de", { source: "de", read: { readAt: now, madeAt: null, unread: 0, undrawn: 0, newestAt: now }, warnings, box: [5, 47, 15, 55], pack: new Uint8Array(1), exact: Object.fromEntries(warnings.map((w, i) => [w.id, [[ring(i)]]])), boxes: Object.fromEntries(warnings.map((w) => [w.id, [5, 47, 15, 55]])), words: {} });

  const us = { alerts: [{ event: "Tornado Warning" }] };
  let asking = true;
  const places = Promise.all(Array.from({ length: 200 }, (_, i) => GET(new Request(`http://x/api/world-warnings?lat=${50 + (i % 20) / 10}&lon=${9 + i / 100}`)))).finally(() => (asking = false));
  const waits: number[] = [];
  while (asking) {
    const asked = worked();
    // As a question from outside comes in: behind whatever the app is at.
    await new Promise((r) => setImmediate(r));
    await cachedJsonResponse(new Request("http://x/api/alerts"), us, 15).json();
    waits.push(worked() - asked);
  }
  const answers = await Promise.all((await places).map((r) => r.json()));
  expect(answers.every((a) => a.warnings.length === outlines && a.warnings.every((w: { near?: true }) => !w.near))).toBe(true);
  // It came in between all the time, not once at the end.
  expect(waits.length).toBeGreaterThan(200);
  expect(Math.max(...waits)).toBeLessThan(US_WAITS_MS);
}, 60_000);
