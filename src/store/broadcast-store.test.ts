import { expect, it, vi } from "vitest";
import { translator } from "@/lib/i18n";
import "@/lib/i18n/all";

vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
const { taglineText, useBroadcastStore } = await import("./broadcast-store");
const store = () => useBroadcastStore.getState();

it("brings the station's part back when its name, tag line, logo or LIVE badge changes", () => {
  for (const patch of [{ name: "KXYZ" }, { tagline: "Storm team" }, { logo: null }, { live: true }]) {
    store().setPart("bug", false);
    store().set(patch);
    expect(store().parts.bug, JSON.stringify(patch)).toBe(true);
  }
  store().setPart("bug", false);
  store().set({ tourSeconds: 30, accent: "#112233", boot: true });
  expect(store().parts.bug).toBe(false);
});

it("says the tag line it came with in the person's language, and a typed one as typed", () => {
  expect(taglineText("Radar · Warnings", translator("es"))).toBe("Radar · Avisos");
  expect(taglineText("Storm team", translator("es"))).toBe("Storm team");
});
