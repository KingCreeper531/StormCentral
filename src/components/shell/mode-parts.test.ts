import { afterEach, describe, expect, it, vi } from "vitest";
import { MODE_CODE, onceOpen } from "./mode-parts";

describe("the other modes' code", () => {
  afterEach(() => void vi.restoreAllMocks());
  const tick = () => new Promise((r) => setTimeout(r));

  it("waits until the open mode's own is in", async () => {
    let come: (Part: React.ComponentType) => void = () => {};
    vi.spyOn(MODE_CODE, "severe").mockReturnValue(new Promise((r) => (come = r)));
    const begin = vi.fn();
    onceOpen("severe", begin);
    await tick();
    expect(begin).not.toHaveBeenCalled();
    come(() => null);
    await tick();
    expect(begin).toHaveBeenCalledOnce();
  });

  it("isn't asked for once another mode is opened, and comes when the open one's can't be had", async () => {
    vi.spyOn(MODE_CODE, "severe").mockRejectedValue(new Error("offline"));
    const [left, stayed] = [vi.fn(), vi.fn()];
    onceOpen("severe", left)();
    onceOpen("severe", stayed);
    await tick();
    expect(left).not.toHaveBeenCalled();
    expect(stayed).toHaveBeenCalledOnce();
  });
});
