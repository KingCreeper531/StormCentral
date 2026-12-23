import { expect, it, vi } from "vitest";

// Every Stormy program starts with this file, and none can run on the page.
vi.mock("../stormy/runtime", () => {
  throw new Error("a Stormy program was loaded");
});

it("lets the page have future radar's times and labels without its programs", { timeout: 60_000 }, async () => {
  await expect(import("./nowcast")).rejects.toThrow();
  const [{ useNowcast }, { useRadarLoop }] = await Promise.all([import("@/hooks/use-nowcast"), import("@/hooks/use-radar-loop")]);
  expect(useNowcast).toBeTypeOf("function");
  expect(useRadarLoop).toBeTypeOf("function");
});
