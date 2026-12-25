import { describe, expect, it } from "vitest";
import { destination } from "../geo";
import { angleBetween, degreesUp, focalOf, looking, project, stretchOf, TurnCheck, type Attitude } from "./view";

const pic = { width: 400, height: 800, focal: 600, screenAngle: 0 };
/** Held upright, its back to `bearing`, tipped up by `up`. */
const held = (bearing: number, up = 0): Attitude => ({ alpha: (360 - bearing) % 360, beta: 90 + up, gamma: 0 });

describe("the camera's view", () => {
  it("knows which way an upright phone looks", () => {
    for (const b of [0, 45, 90, 200, 315])
      for (const up of [-20, 0, 30]) {
        const l = looking(held(b, up));
        expect(Math.abs(angleBetween(l.bearing, b))).toBeLessThan(1e-6);
        expect(l.up).toBeCloseTo(up);
      }
  });

  it("puts what it looks at in the middle, the east to the right of the north, and the sky on top", () => {
    expect(project(200, 10, held(200, 10), pic)).toMatchObject({ x: expect.closeTo(200), y: expect.closeTo(400) });
    expect(project(10, 0, held(0), pic)!.x).toBeCloseTo(200 + 600 * Math.tan((10 * Math.PI) / 180));
    expect(project(0, 10, held(0), pic)!.y).toBeCloseTo(400 - 600 * Math.tan((10 * Math.PI) / 180));
    expect(project(180, 0, held(0), pic)).toBeNull();
  });

  it("holds the horizon level however the phone is tilted sideways", () => {
    // The same direction of the camera, the phone lying on its left or right side: the screen turns with it.
    const side: Attitude = { alpha: 90, beta: 0, gamma: -90 };
    const l = looking(side);
    expect(l.up).toBeCloseTo(0);
    const wide = { width: 800, height: 400, focal: 600, screenAngle: 90 };
    const [mid, right, above] = [project(l.bearing, 0, side, wide)!, project(l.bearing + 10, 0, side, wide)!, project(l.bearing, 10, side, wide)!];
    expect(mid).toMatchObject({ x: expect.closeTo(400), y: expect.closeTo(200) });
    expect(right.x).toBeGreaterThan(mid.x + 90);
    expect(right.y).toBeCloseTo(mid.y);
    expect(above.y).toBeLessThan(mid.y - 90);
  });

  it("knows how a picture that covers the screen is cut", () => {
    // 1920 x 1080 turned upright on a screen of the same shape, and on a narrower one of the same height.
    expect(focalOf({ width: 450, height: 800 }, { width: 1080, height: 1920 })).toBeCloseTo(400 / Math.tan((33 * Math.PI) / 180));
    expect(focalOf({ width: 360, height: 800 }, { width: 1080, height: 1920 })).toBeCloseTo(400 / Math.tan((33 * Math.PI) / 180));
  });

  it("says how high a storm stands, with the Earth's curve", () => {
    expect(degreesUp(13.716, 48.28)).toBeCloseTo(15.7, 1);
    expect(degreesUp(13.716, 96.56)).toBeCloseTo(7.7, 1);
    expect(degreesUp(0.1, 96.56)).toBeLessThan(0);
  });

  it("gives a stretch as wide as what isn't known", () => {
    const here = { lat: 40, lon: -100 };
    const at = (miles: number, compass: number) => stretchOf(destination(here, 250, miles * 1.609), 10, here, compass);
    expect(at(30, 15).bearing).toBeCloseTo(250, 0);
    expect(at(30, 15).half).toBeGreaterThan(30);
    expect(at(30, 5).half).toBeLessThan(13);
    expect(at(10, 5).half).toBeGreaterThan(20);
  });

  it("finds a compass that metal pulls aside, once the phone has turned", () => {
    const [good, bent] = [new TurnCheck(), new TurnCheck()];
    for (let real = 0; real < 200; real += 5) {
      good.add(real + 40, real, real * 50);
      bent.add(real + 40 + 20 * Math.sin((real * Math.PI) / 180), real, real * 50);
    }
    expect(good.apart).toBeLessThan(1);
    expect(bent.apart).toBeGreaterThan(18);
    // Away from the metal again.
    for (let real = 0; real < 200; real += 5) bent.add(real + 40, real, 60_000 + real * 50);
    expect(bent.apart).toBeLessThan(1);
  });
});
