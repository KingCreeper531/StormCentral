import { expect, it, vi } from "vitest";
import type { RadarFrame } from "./frames";
import { safeId } from "./safe-id";

vi.mock("maplibre-gl", () => ({ addProtocol: () => {} }));

it("names a frame as the map has it in the colour-blind safe colours", async () => {
  vi.stubGlobal("Worker", class { postMessage() {} terminate() {} });
  vi.stubGlobal("document", { hidden: false, addEventListener() {}, removeEventListener() {} }); // its worker rests when the page does
  const { safeFrames } = await import("./recolor-client");
  const frames = [{ id: "a", time: 0, tileUrl: "https://x.test/{z}" }, { id: "b", time: 0, tileUrl: "", sweep: {} }] as unknown as RadarFrame[];
  expect(frames.map(safeId)).toEqual(safeFrames(frames).map((f) => f.id));
  vi.unstubAllGlobals();
});
