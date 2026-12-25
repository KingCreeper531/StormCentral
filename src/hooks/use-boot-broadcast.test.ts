import { describe, expect, it, vi } from "vitest";
import { BROADCAST_KEY, savedBoot } from "@/lib/broadcast/boot";
import { shouldBootBroadcast } from "./use-boot-broadcast";

describe("booting into Broadcast mode", () => {
  it("goes to Broadcast mode on the first open when the setting is on", () => {
    expect(shouldBootBroadcast(true, "", false)).toBe(true);
    expect(shouldBootBroadcast(true, "?lat=35&lon=-97", false)).toBe(true);
  });

  it("stays in the app when it's off, already done in this tab, or the link picks a mode", () => {
    expect(shouldBootBroadcast(false, "", false)).toBe(false);
    expect(shouldBootBroadcast(true, "", true)).toBe(false);
    expect(shouldBootBroadcast(true, "?mode=severe", false)).toBe(false);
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
