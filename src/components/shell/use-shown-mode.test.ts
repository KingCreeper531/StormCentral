import { afterEach, expect, it, vi } from "vitest";
import { preloadPart } from "@/hooks/use-part";
import { MODE_CODE } from "./mode-parts";
import { staysFor } from "./use-shown-mode";

afterEach(() => void vi.restoreAllMocks());

it("keeps the page in front only for a map whose code isn't here", async () => {
  expect(staysFor("severe")).toBe(true);
  // The others have a page's outline to show while they load.
  expect(staysFor("air")).toBe(false);
  vi.spyOn(MODE_CODE, "severe").mockResolvedValue(() => null);
  await preloadPart(MODE_CODE.severe);
  expect(staysFor("severe")).toBe(false);
});
