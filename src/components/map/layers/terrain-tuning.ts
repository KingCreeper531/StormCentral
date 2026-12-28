import type { Map as MlMap } from "maplibre-gl";

/*
 * What MapLibre can do with its ground but has no option for. All of it does nothing on a map without terrain. Where an
 * update of MapLibre has renamed a part (terrain-tuning.test.ts says so), the map does it MapLibre's own way: the ground
 * is as fine as that has it, and a new height sets the terrain anew.
 */

const has = (o: unknown, ...parts: string[]) => typeof o === "object" && o !== null && parts.every((p) => p in o);

/** Pixels a side of the ground's pictures, for each on the screen. Every picture is painted anew. */
export function setGroundQuality(map: MlMap, quality: number) {
  const { terrain } = map;
  const pictures = map.painter?.renderToTexture as { rttSize?: number } | null;
  if (!has(terrain, "qualityFactor", "tileManager") || !has(terrain.tileManager, "tileSize", "releaseAllRTT") || !has(pictures, "rttSize") || terrain.qualityFactor === quality) return;
  terrain.qualityFactor = quality;
  pictures!.rttSize = terrain.tileManager.tileSize * quality;
  terrain.tileManager.releaseAllRTT();
  map.triggerRepaint();
}

/** Squares a side each tile of the ground is bent in. */
export function setGroundMesh(map: MlMap, size: number) {
  const { terrain, painter } = map;
  if (!has(terrain, "meshSize", "_meshCache") || !has(painter, "markTerrainDepthDirty") || terrain.meshSize === size) return;
  terrain.meshSize = size;
  for (const mesh of Object.values(terrain._meshCache)) mesh.destroy();
  terrain._meshCache = {};
  painter.markTerrainDepthDirty();
  map.triggerRepaint();
}

/** Whether the height can change while everything the ground has stays: else a glide would set the terrain anew with each step. */
export const heightGlides = ({ terrain, painter, _camera }: MlMap): boolean =>
  has(terrain, "exaggeration", "options", "coverage", "resetElevationCache") && has(terrain.coverage, "exaggeration") && has(painter, "markTerrainDepthDirty") && has(_camera, "setTerrain");

/**
 * How many times higher than they are the mountains stand. It counts from the sea, so near Denver a step from 1.5 to 1
 * is 800 meters. Only for a map at rest: then the camera goes along with the ground it looks at. Under a finger or in a
 * flight MapLibre holds its height, and the ground would come up to it.
 */
export function setGroundHeight(map: MlMap, times: number) {
  const { terrain } = map;
  if (!terrain || map.getTerrain()?.exaggeration === times) return;
  if (!heightGlides(map)) return void map.setTerrain({ ...map.getTerrain()!, exaggeration: times });
  terrain.exaggeration = times;
  // The options are what `getTerrain` gives, the other keeps its own copy for where a finger points.
  terrain.options = { ...terrain.options, exaggeration: times };
  (terrain.coverage as unknown as { exaggeration: number }).exaggeration = times;
  terrain.resetElevationCache();
  map.painter.markTerrainDepthDirty();
  // The same terrain once more: the camera looks how high its center lies now.
  map._camera.setTerrain(terrain);
  map.style.triggerSymbolPlacement();
  map.triggerRepaint();
}
