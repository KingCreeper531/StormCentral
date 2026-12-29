import { expect, it, vi } from "vitest";
import { MODE_CODE } from "@/components/shell/mode-parts";

// Every Stormy program starts with this file, and they only run in the workers.
vi.mock("./runtime", () => {
  throw new Error("a Stormy program was loaded");
});

// Next takes its require() along; here that's an import.
vi.mock("@/components/modes/severe-mode-file", async () => {
  const { SevereMode } = await import("@/components/modes/severe-mode");
  return { start: () => SevereMode };
});

it("no mode's code brings the Stormy programs to the page", { timeout: 120_000 }, async () => {
  await expect(import("@/lib/radar/nowcast")).rejects.toThrow();
  for (const [mode, load] of Object.entries(MODE_CODE)) expect(await load(), mode).toBeTypeOf("function");
  // The radar's map comes behind its page.
  expect((await import("@/components/radar/radar-map")).RadarMap).toBeDefined();
});
