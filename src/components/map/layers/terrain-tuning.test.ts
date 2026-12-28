import type { Map as MlMap } from "maplibre-gl";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { heightGlides, setGroundHeight, setGroundMesh, setGroundQuality } from "./terrain-tuning";

const root = path.resolve(import.meta.dirname, "../../../..");
const source = (f: string) => readFileSync(path.join(root, "node_modules/maplibre-gl/src", f), "utf8");

describe("the inner parts of MapLibre's terrain that we use", () => {
  it.each([
    ["ui/map.ts", ["new RenderToTexture(this.painter, this.terrain)", "this._camera.setTerrain(this.terrain)"]],
    ["render/terrain.ts", ["qualityFactor: number", "meshSize: number", "exaggeration: number", "options: TerrainSpecification", "_meshCache:", "coverage: TerrainCoverage", "tileManager: TerrainTileManager", "resetElevationCache()"]],
    ["render/terrain_coverage.ts", ["private readonly exaggeration: number"]],
    ["webgl/render_to_texture.ts", ["this.rttSize = terrain.tileManager.tileSize * terrain.qualityFactor"]],
    ["tile/terrain_tile_manager.ts", ["releaseAllRTT()", "tileSize: number"]],
    ["render/painter.ts", ["markTerrainDepthDirty()"]],
    ["ui/camera.ts", ["setTerrain(terrain: Terrain)", "this._applyTerrainChange()"]],
    ["style/style.ts", ["triggerSymbolPlacement()", "hasTransitions()"]],
  ])("are still in %s", (file, parts) => {
    const text = source(file);
    for (const part of parts) expect(text, `${part}: see terrain-tuning.ts`).toContain(part);
  });
  it("are lost with every setTerrain, so only the terrain's own files call it", () => {
    const files = readdirSync(path.join(root, "src"), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
    const layers = path.join("components", "map", "layers");
    expect(files.filter((f) => readFileSync(path.join(root, "src", f), "utf8").includes(".setTerrain(")).sort()).toEqual([path.join(layers, "terrain-3d-layer.tsx"), path.join(layers, "terrain-tuning.ts")]);
  });
});

function map() {
  const terrain = {
    options: { source: "dem", exaggeration: 0 },
    exaggeration: 0,
    qualityFactor: 2,
    meshSize: 128,
    _meshCache: { m: { destroy: vi.fn() } },
    coverage: { exaggeration: 0 },
    resetElevationCache: vi.fn(),
    tileManager: { tileSize: 512, releaseAllRTT: vi.fn() },
  };
  const m = {
    terrain,
    painter: { renderToTexture: { rttSize: 1024 }, markTerrainDepthDirty: vi.fn() },
    _camera: { setTerrain: vi.fn() },
    style: { triggerSymbolPlacement: vi.fn() },
    triggerRepaint: vi.fn(),
    setTerrain: vi.fn(),
    getTerrain: () => terrain.options,
  };
  return { m, on: m as unknown as MlMap };
}
const without = (o: object, part: string) => void Reflect.deleteProperty(o, part);

describe("tuning the ground", () => {
  it("sets what the device should have, and keeps the terrain", () => {
    const { m, on } = map();
    setGroundQuality(on, 1.5);
    setGroundMesh(on, 64);
    setGroundHeight(on, 1.5);
    expect([m.terrain.qualityFactor, m.painter.renderToTexture.rttSize, m.terrain.meshSize, m.terrain.exaggeration, m.terrain.coverage.exaggeration]).toEqual([1.5, 768, 64, 1.5, 1.5]);
    expect(on.getTerrain()).toEqual({ source: "dem", exaggeration: 1.5 });
    expect(m._camera.setTerrain).toHaveBeenCalledWith(m.terrain);
    expect(m.setTerrain).not.toHaveBeenCalled();
  });
  it.each(["exaggeration", "options", "coverage", "resetElevationCache"])("goes MapLibre's own way for the height without the terrain's %s", (part) => {
    const { m, on } = map();
    const options = m.terrain.options;
    m.getTerrain = () => options;
    without(m.terrain, part);
    expect(heightGlides(on)).toBe(false);
    setGroundHeight(on, 1.5);
    expect(m.setTerrain).toHaveBeenCalledWith({ source: "dem", exaggeration: 1.5 });
  });
  it.each(["qualityFactor", "meshSize", "_meshCache", "tileManager"])("leaves the ground as MapLibre has it without %s, and nothing breaks", (part) => {
    const { m, on } = map();
    without(m.terrain, part);
    setGroundQuality(on, 1);
    setGroundMesh(on, 64);
    if (part === "qualityFactor" || part === "tileManager") expect(m.painter.renderToTexture.rttSize).toBe(1024);
    else expect(m.terrain._meshCache?.m?.destroy ?? vi.fn()).not.toHaveBeenCalled();
  });
  it("does nothing on a map without terrain", () => {
    const flat = { terrain: null, painter: { renderToTexture: null }, getTerrain: () => null } as unknown as MlMap;
    expect(() => (setGroundQuality(flat, 1), setGroundMesh(flat, 64), setGroundHeight(flat, 1))).not.toThrow();
  });
});
