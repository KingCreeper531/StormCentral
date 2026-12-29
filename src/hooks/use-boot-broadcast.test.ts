import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { BROADCAST_KEY, savedBoot, shouldBootBroadcast } from "@/lib/broadcast/boot";

describe("booting into Broadcast mode", () => {
  it("goes to Broadcast mode on the first open when the setting is on", () => {
    expect(shouldBootBroadcast(true, "")).toBe(true);
    expect(shouldBootBroadcast(true, "?lat=35&lon=-97")).toBe(true);
    // The hook has the name of the saved settings itself, so that not every page loads this code.
    expect(readFileSync("src/hooks/use-boot-broadcast.ts", "utf8")).toContain(`savedIn("${BROADCAST_KEY}")`);
  });

  it("stays in the app when it's off, or the link picks a mode", () => {
    expect(shouldBootBroadcast(false, "")).toBe(false);
    expect(shouldBootBroadcast(true, "?mode=severe")).toBe(false);
  });

  it("reads the setting as the settings save it", async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    const { useBroadcastStore } = await import("@/store/broadcast-store");
    const saved = () => savedBoot(kept.get(BROADCAST_KEY) ?? null);
    expect(saved()).toBe(false);
    useBroadcastStore.getState().set({ boot: true });
    expect(saved()).toBe(true);
    useBroadcastStore.getState().set({ boot: false });
    expect(saved()).toBe(false);
    expect(savedBoot("not JSON")).toBe(false);
    vi.unstubAllGlobals();
  });
});
