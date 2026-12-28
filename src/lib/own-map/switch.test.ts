import { afterEach, describe, expect, it, vi } from "vitest";
import { ownGroundOn } from "./switch";

afterEach(() => vi.unstubAllGlobals());
const at = (search: string, storage: Partial<Storage>) => {
  vi.stubGlobal("location", { search });
  vi.stubGlobal("localStorage", storage);
  return ownGroundOn();
};

describe("our own ground", () => {
  it("is on for everybody, and stays off for who turned it off", () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    expect(["", "?ownground=off", "", "?ownground=on", ""].map((search) => at(search, storage))).toEqual([true, false, false, true, true]);
  });
  it("can be turned off where nothing can be kept", () => {
    const no = () => {
      throw new Error("blocked");
    };
    expect([at("?ownground=off", { getItem: no, setItem: no }), at("", { getItem: no, setItem: no })]).toEqual([false, true]);
  });
});
