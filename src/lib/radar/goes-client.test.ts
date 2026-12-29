import { afterEach, expect, it, vi } from "vitest";
import { TILE_TIMEOUT_MS } from "./goes-tile";

type Handler = (p: { url: string }, stop: AbortController) => Promise<{ data: unknown }>;
const handlers = vi.hoisted(() => new Map<string, unknown>());
vi.mock("maplibre-gl", () => ({ addProtocol: (scheme: string, h: unknown) => handlers.set(scheme, h) }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("counts a tile as failed when the worker never answers, not even to a stop", async () => {
  vi.useFakeTimers();
  const sent: unknown[] = [];
  vi.stubGlobal("OffscreenCanvas", class {});
  vi.stubGlobal("Worker", class {
    postMessage(m: unknown) {
      sent.push(m);
    }
  });
  const { throughGoes } = await import("./goes-client");
  expect(throughGoes("https://x/1/2/3.png", true)).toBe("goes-gray://https://x/1/2/3.png");
  const tile = (handlers.get("goes-gray") as Handler)({ url: "goes-gray://https://x/1/2/3.png" }, new AbortController());
  const failed = expect(tile).rejects.toThrow("GIBS tile: 0");
  await vi.advanceTimersByTimeAsync(TILE_TIMEOUT_MS);
  await failed;
  expect(sent).toEqual([{ id: 1, url: "https://x/1/2/3.png", gray: true }, { id: 1 }]);
});
