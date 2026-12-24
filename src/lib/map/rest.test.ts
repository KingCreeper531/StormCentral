import { afterEach, describe, expect, it, vi } from "vitest";
import { useAppStore } from "@/store/app-store";
import { restWhenLeft } from "./rest";

const drawn = vi.fn();
class Map {
  triggerRepaint() {
    drawn();
  }
}

describe("restWhenLeft", () => {
  afterEach(() => {
    drawn.mockClear();
    useAppStore.setState({ mode: "daily", professional: false });
  });

  it("stops the map's pictures when another mode is pressed, and goes on when it's this one again", () => {
    useAppStore.setState({ mode: "severe" });
    const map = new Map();
    const stop = restWhenLeft(map, "severe");
    map.triggerRepaint();
    expect(drawn).toHaveBeenCalledTimes(1);
    useAppStore.setState({ mode: "daily" });
    map.triggerRepaint();
    expect(drawn).toHaveBeenCalledTimes(1);
    useAppStore.setState({ mode: "severe" }); // what it missed is drawn
    expect(drawn).toHaveBeenCalledTimes(2);
    map.triggerRepaint();
    expect(drawn).toHaveBeenCalledTimes(3);
    stop();
  });

  it("goes on drawing where Professional mode was left on but is off: that page is the radar", () => {
    useAppStore.setState({ mode: "professional", professional: false });
    const map = new Map();
    const stop = restWhenLeft(map, "severe");
    map.triggerRepaint();
    expect(drawn).toHaveBeenCalledTimes(1);
    stop();
  });
});
