import { expect, it, vi } from "vitest";
import type { RadarLoop } from "@/hooks/use-radar-loop";
import { translator } from "@/lib/i18n/core";
import { onlyThis, stormSays } from "./storm-3d-clip";

const t = translator("en");
const cell = { id: "a", lat: 35.5, lon: -98, icao: "KTLX" };

it("says in a clip that an old storm is a replay, and when it was", () => {
  const time = Date.parse("2013-05-31T23:19:11Z");
  expect(stormSays({ cell: { ...cell, replay: { name: "El Reno tornado (2013)", at: time } }, time }, t)).toMatchObject({ title: "Replay: El Reno tornado (2013), storm in 3D, KTLX radar", time });
  expect(stormSays({ cell, time }, t).title).toBe("Storm in 3D, KTLX radar");
});

it("has one picture of a storm in 3D, and leaves the loop where it is", () => {
  const setIndex = vi.fn();
  const frames = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const one = onlyThis({ frames, index: 1, ready: [true, true, false], buffered: 2, setIndex } as unknown as RadarLoop);
  expect(one.frames).toEqual([{ id: "b" }]);
  expect(one).toMatchObject({ index: 0, ready: [true], buffered: 1 });
  one.setIndex(0);
  expect(setIndex).toHaveBeenCalledWith(1);
});
