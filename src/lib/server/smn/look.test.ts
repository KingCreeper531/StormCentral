import { describe, expect, it } from "vitest";
import { decodePng, type Pixels } from "../png";
import { CLEAR, ECHO, look, OUTSIDE, UNKNOWN } from "./look";
import { encodePng, seenIn, square } from "./tile";

const N = 1000;
type Draw = (x: number, y: number, r: number, deg: number) => boolean;
/** A picture like SMN's: two see-through colors, one inside the circle, one outside, and echoes in green. */
function picture(echo: Draw, circle = true): Pixels {
  const rgba = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const [dx, dy] = [x + 0.5 - N / 2, y + 0.5 - N / 2];
      const r = Math.hypot(dx, dy);
      const deg = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
      rgba.set(r > N / 2 && circle ? [149, 108, 66, 0] : echo(x, y, r, deg) ? [0, 200, 30, 255] : [212, 155, 95, 0], 4 * (y * N + x));
    }
  return { width: N, height: N, rgba };
}
const at = (says: Uint8Array, r: number, deg: number) => says[Math.floor(N / 2 - r * Math.cos((deg * Math.PI) / 180)) * N + Math.floor(N / 2 + r * Math.sin((deg * Math.PI) / 180))];
const storm: Draw = (x, y) => Math.hypot(x - 420, y - 460) < 40;

describe("what a picture says", () => {
  it("tells apart where the radar looks, where it saw nothing, and an echo", () => {
    const says = look(picture(storm));
    expect([says[0], says[500 * N + 700], says[460 * N + 420]]).toEqual([OUTSIDE, CLEAR, ECHO]);
  });
  it("a line from the radar outwards isn't rain, and isn't dry", () => {
    const says = look(picture((x, y, r, deg) => storm(x, y, r, deg) || (r > 60 && Math.abs(deg - 111) < 0.7 && Math.floor(r / 9) % 3 > 0)));
    expect([150, 300, 450].map((r) => at(says, r, 111))).toEqual([UNKNOWN, UNKNOWN, UNKNOWN]);
    expect([at(says, 300, 118), says[460 * N + 420]]).toEqual([CLEAR, ECHO]);
  });
  it("nor are a faint line of dots, and specks", () => {
    const says = look(picture((x, y, r, deg) => (Math.abs(deg - 315) < 0.5 && r > 200 && Math.floor(r) % 30 < 4) || (x > 700 && x < 703 && y > 300 && y < 303)));
    expect([says.includes(ECHO), says.includes(UNKNOWN)]).toEqual([false, true]);
  });
  it("a narrow squall line that points at the radar stays, and so does a ring of showers", () => {
    const line = look(picture((_, __, r, deg) => r > 150 && r < 300 && Math.abs(deg - 80) < 5));
    expect([at(line, 200, 80), at(line, 280, 80)]).toEqual([ECHO, ECHO]);
    const showers = look(picture((_, __, r, deg) => Math.abs(r - 250) < 8 && deg % 12 < 4));
    expect(at(showers, 250, 26)).toBe(ECHO);
  });
  it("a picture without its circle is refused: dry and not looked at would look alike", () => {
    expect(() => look(picture(storm, false))).toThrow("no circle");
  });
});

describe("a map square", () => {
  const file = encodePng(picture((x, y, r, deg) => storm(x, y, r, deg) || (r > 60 && Math.abs(deg - 111) < 0.7)).rgba, N, N);
  const west = seenIn(file, [-104, 15, -96, 23]);
  it("comes back out of its own file as it went in", () => {
    const { rgba, width } = decodePng(file);
    expect([width, ...rgba.subarray(4 * (460 * N + 420), 4 * (460 * N + 420) + 4)]).toEqual([N, 0, 200, 30, 255]);
  });
  it("has SMN's color where there's an echo, gray stripes where it isn't known, and nothing where no radar looks", () => {
    const colors = (s: Uint8Array | null) => new Set(Array.from({ length: 256 * 256 }, (_, i) => s!.subarray(4 * i, 4 * i + 4).join()));
    expect(colors(square([west], 5, 7, 14))).toEqual(new Set(["0,0,0,0", "0,200,30,255", "110,116,128,150"]));
    expect(square([west], 5, 12, 14)).toBeNull();
    expect(square([], 5, 7, 14)).toBeNull();
  });
  it("where the nearer radar doesn't know, the other one is asked", () => {
    const clear = seenIn(encodePng(picture(() => false).rgba, N, N), [-103.5, 15, -95.5, 23]);
    const gray = (s: Uint8Array | null) => s!.filter((v, i) => i % 4 === 3 && v === 150).length;
    expect(gray(square([west], 5, 7, 14))).toBeGreaterThan(0);
    expect(gray(square([west, clear], 5, 7, 14))).toBeLessThan(gray(square([west], 5, 7, 14)));
  });
});
