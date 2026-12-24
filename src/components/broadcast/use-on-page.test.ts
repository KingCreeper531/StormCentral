import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const disk = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => void disk.set(k, v), removeItem: (k: string) => void disk.delete(k) });

const { useAirStore } = await import("@/store/air-store");
const { useAppStore } = await import("@/store/app-store");
const { savedStores } = await import("./saved-stores");
const { onNewPlace } = await import("./use-on-page");

const CULBERTSON = { lat: 40.23, lon: -100.84, name: "Culbertson, NE", source: "search" as const };
const MIAMI = { lat: 25.77, lon: -80.19, name: "Miami, FL", source: "search" as const };

describe("a new place while on air", () => {
  let off: () => void;
  beforeEach(() => {
    useAppStore.setState({ hydrated: true, location: MIAMI });
    useAirStore.setState({ scene: "s1", tour: true, follow: false });
    off = onNewPlace();
  });
  afterEach(() => off());

  it("ends the scene of the old one", () => {
    useAppStore.getState().setLocation(CULBERTSON);
    expect(useAirStore.getState()).toMatchObject({ scene: null, tour: false, follow: true });
  });

  it("leaves the scene on air alone when it's only taken over from the other window", () => {
    const { all, take } = savedStores({ app: useAppStore });
    const { key, state } = all()[0]!;
    take({ key, state: { ...(state as object), location: CULBERTSON } });
    expect(useAppStore.getState().location.name).toBe("Culbertson, NE");
    expect(useAirStore.getState()).toMatchObject({ scene: "s1", tour: true, follow: false });
  });
});
