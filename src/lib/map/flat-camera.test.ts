import { describe, expect, it } from "vitest";
import { FlatCamera, inWorld } from "./flat-camera";

const box = (clientWidth: number, clientHeight: number) => ({ clientWidth, clientHeight }) as HTMLElement;
const OKC: [number, number] = [-97.5164, 35.4676];
const none = { top: 0, right: 0, bottom: 0, left: 0 };

// Against MapLibre 6.23 itself the sums were compared in a browser: 4,500 views, 3e-10 px apart at most.
describe("the camera before the map", () => {
  it("has its place in the middle of what isn't covered", () => {
    const c = new FlatCamera(box(390, 541), { center: OKC, zoom: 6, padding: { top: 87, right: 8, bottom: 8, left: 28 } });
    const { x, y } = c.project(OKC);
    expect(x).toBeCloseTo((28 + 390 - 8) / 2, 6);
    expect(y).toBeCloseTo((87 + 541 - 8) / 2, 6);
    // One degree at zoom 6 is 512 * 64 / 360 px.
    expect(c.project([OKC[0] + 1, OKC[1]]).x - x).toBeCloseTo(91.0222, 3);
  });

  it("follows a finger to the pixel, and stays there", () => {
    const c = new FlatCamera(box(390, 541), { center: OKC, zoom: 7.3, padding: none });
    const before = c.project(OKC);
    const said: [string, boolean][] = [];
    for (const type of ["movestart", "move", "moveend"]) c.on(type, (e) => said.push([type, !!e.originalEvent]));
    c.grab({});
    expect(c.isMoving()).toBe(true);
    c.drag({ x: 90, y: 100 }, { x: 30, y: 131 }, 0, {});
    c.drag({ x: 30, y: 131 }, { x: 40, y: 130 }, 0, {});
    c.letGo({});
    const after = c.project(OKC);
    expect([after.x - before.x, after.y - before.y].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([-50, 30]);
    // As by hand: what frames a warning lets go of the map then.
    expect(said).toEqual([["movestart", true], ["move", true], ["move", true], ["moveend", true]]);
    expect(c.isMoving()).toBe(false);
  });

  it("keeps what's between two fingers there while they open, and zooms by how far they do", () => {
    const c = new FlatCamera(box(390, 541), { center: OKC, zoom: 6, padding: { top: 87, right: 8, bottom: 8, left: 28 } });
    const [from, to] = [{ x: 120, y: 400 }, { x: 180, y: 390 }];
    const p = c.project(OKC);
    const off = [p.x - from.x, p.y - from.y];
    c.drag(from, to, 1, {});
    expect(c.getZoom()).toBe(7);
    // Twice as far from there as before.
    const now = c.project(OKC);
    expect(now.x - to.x).toBeCloseTo(off[0]! * 2, 6);
    expect(now.y - to.y).toBeCloseTo(off[1]! * 2, 6);
  });

  it("zooms by the buttons around its middle, says that it was by hand, and doesn't go on for ever", () => {
    const c = new FlatCamera(box(390, 541), { center: OKC, zoom: 6, padding: none });
    const by: unknown[] = [];
    c.on("movestart", (e) => by.push(e.originalEvent));
    c.zoomIn({}, { originalEvent: "press" });
    expect([c.getZoom(), c.getCenter(), by]).toEqual([7, { lng: OKC[0], lat: OKC[1] }, ["press"]]);
    for (let i = 0; i < 20; i++) c.zoomOut();
    expect(c.getZoom()).toBe(3);
  });

  it("has the other side's longitude past the date line", () => {
    const c = new FlatCamera(box(390, 541), { center: [179.9, 52], zoom: 6, padding: none });
    c.drag({ x: 100, y: 9 }, { x: 0, y: 9 }, 0, {});
    expect(c.getCenter().lng).toBeCloseTo(179.9 + 100 / 91.0222 - 360, 3);
  });

  it("knows the edges as the map would have them: never so wide that nothing is left", () => {
    const c = new FlatCamera(box(320, 337), { center: OKC, zoom: 6, padding: { top: 300, right: 8, bottom: 200, left: 8 } });
    const { top, bottom } = c.getPadding();
    expect(337 - top - bottom).toBeGreaterThanOrEqual(160);
  });

  it("keeps what lies past the poles on the map", () => {
    expect(inWorld(0, 90)[1]).toBeCloseTo(0, 6);
    expect(inWorld(0, 0)).toEqual([0.5, 0.5]);
  });
});
