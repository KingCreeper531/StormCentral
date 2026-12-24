import { afterEach, expect, it, vi } from "vitest";
import { register } from "./instrumentation";

vi.mock("./lib/server/direct", () => {
  throw new Error("can't be loaded");
});
afterEach(() => void vi.unstubAllEnvs());

it("starts the server even when what makes it faster can't be loaded", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(register()).resolves.toBeUndefined();
  expect(said).toHaveBeenCalledOnce();
});
