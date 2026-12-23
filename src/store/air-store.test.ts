import { beforeEach, describe, expect, it } from "vitest";
import { NEW_SESSION, useAirStore } from "./air-store";

const air = () => useAirStore.getState();

describe("what's on air for this visit", () => {
  beforeEach(() => useAirStore.setState(NEW_SESSION));

  it("a scene picks its own warning again, and a picked warning leaves the scene and its tour", () => {
    air().setPick({ id: "w1" });
    air().goScene("s1");
    expect(air()).toMatchObject({ pick: "auto", scene: "s1", sceneTurn: 1 });
    air().setTour(true);
    air().setPick({ id: "w2" });
    expect(air()).toMatchObject({ pick: { id: "w2" }, follow: true, scene: null, tour: false });
  });

  it("no warning stays no warning from scene to scene", () => {
    air().setPick("none");
    air().goScene("s1");
    expect(air().pick).toBe("none");
  });

  it("the same scene can be shown again after moving the map", () => {
    air().goScene("s1");
    air().goScene("s1");
    expect(air().sceneTurn).toBe(2);
  });

  it("going on air twice keeps the first time, and ending lets go of the held picture", () => {
    air().goOnAir();
    const { since } = air();
    air().goOnAir();
    expect(air().since).toBe(since);
    air().setHeld(true);
    expect(air().heldSince).not.toBeNull();
    air().goOffAir();
    expect(air()).toMatchObject({ since: null, held: false, heldSince: null });
  });

  it("the loop stands still on a scan until it runs again", () => {
    air().showScan(5);
    expect(air()).toMatchObject({ playing: false, at: 5 });
    air().setPlaying(true);
    expect(air()).toMatchObject({ playing: true, at: null });
  });
});
