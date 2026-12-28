/**
 * Where the buildings in 3D would keep the sun off the ground ("Shadows" in Map style, on with them): one layer of the
 * map's own, on the ground under every name (WebGL2). All shadows are drawn into a picture of their own first, at half
 * the size, so that where two fall on one place it isn't darker; that is then laid over the ground in one gray, as a
 * bluish one would be light rain. While the map moves there are none, as without a graphics chip they cost a third more
 * time for each picture; they come back softly when it rests, and then it isn't drawn again for them. When there are any:
 * components/map/layers/buildings-3d-layer.tsx.
 */
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from "maplibre-gl";
import { sunPosition } from "../astro/sun";
import { compiled, free, FULL, sized, type Copy, type Program } from "../living/gl";
import { BUILDINGS_3D_ID, grownAt } from "./buildings-3d";
import { cityShapes, ROOF_NUMBERS, WALL_NUMBERS, type CityShapes } from "./city-shapes";
import { SLOTS } from "./dress";

export const SHADOWS_ID = `${BUILDINGS_3D_ID}-shadows`;
const EARTH_M = 40_075_016.7;
/** Their picture is so many times smaller than the map's: soft edges, and a quarter of the work. */
const SMALLER = 2;

/** How long they take to go when the map moves, and to come back. */
const [GO_MS, COME_MS] = [120, 300];

/** Lower than the first of these the sun throws none, from the second on whole ones: before that they reach over half the city, from towers no tile here has. */
const [SUN_FROM, SUN_FULL] = [4, 12];
/** How much darker the ground is in them. */
const DARK = 0.22;

/** How they fall: meters to the east and south for each meter of height, and how dark they are. */
export interface Cast {
  east: number;
  south: number;
  dark: number;
}
/** Null: the sun is down or too low. Of clouds nobody here knows, and the switch says so. */
export function castAt(at: Date, lat: number, lon: number): Cast | null {
  const { altitude, azimuth } = sunPosition(at, lat, lon);
  if (altitude <= SUN_FROM) return null;
  const rad = Math.PI / 180;
  const long = 1 / Math.tan(altitude * rad);
  return { east: -Math.sin(azimuth * rad) * long, south: Math.cos(azimuth * rad) * long, dark: DARK * Math.min(1, (altitude - SUN_FROM) / (SUN_FULL - SUN_FROM)) };
}

/** The layer they go under, of all the map has from the ground up: the first name, sign or line of ours over the streets. */
export const shadowsBefore = (layers: readonly { id: string; type: string }[]): string | undefined =>
  layers.find((l) => l.type === "symbol" || l.id.startsWith("street-") || l.id === SLOTS.base)?.id;

const WALL = `#version 300 es
in vec4 a_ends;
in vec2 a_heights;
uniform mat4 u_matrix;
uniform vec2 u_cast;
void main() {
  float height = gl_VertexID / 2 == 1 ? a_heights.y : a_heights.x;
  gl_Position = u_matrix * vec4((gl_VertexID % 2 == 1 ? a_ends.zw : a_ends.xy) + u_cast * height, 0.0, 1.0);
}`;
const ROOF = `#version 300 es
in vec3 a_corner;
uniform mat4 u_matrix;
uniform vec2 u_cast;
void main() {
  gl_Position = u_matrix * vec4(a_corner.xy + u_cast * a_corner.z, 0.0, 1.0);
}`;
const THERE = `#version 300 es
precision lowp float;
out vec4 color;
void main() {
  color = vec4(1.0);
}`;
const LAID = `#version 300 es
precision mediump float;
uniform sampler2D u_shadows;
uniform highp vec2 u_dot;
uniform float u_dark;
out vec4 color;
void main() {
  color = vec4(0.0, 0.0, 0.0, texture(u_shadows, gl_FragCoord.xy * u_dot).r * u_dark);
}`;

/** The few inner parts of MapLibre this reads: the tile as it came. Where an update has renamed one, there are no shadows (the test beside this says so). */
export interface HousesTile {
  tileID?: { wrap?: number; canonical?: { x: number; y: number; z: number } };
  latestRawTileData?: ArrayBuffer;
}
interface HousesTiles {
  getRenderableIds?: () => string[];
  getTileByID?: (id: string) => HousesTile | undefined;
}

interface Kept {
  walls: WebGLVertexArrayObject;
  roofs: WebGLVertexArrayObject;
  buffers: WebGLBuffer[];
  nWalls: number;
  nCorners: number;
  extent: number;
}
const NONE: CityShapes = { walls: new Int16Array(), roofs: new Int16Array(), triangles: new Uint32Array(), extent: 4096 };

export class CityShadows implements CustomLayerInterface {
  readonly id = SHADOWS_ID;
  readonly type = "custom" as const;
  readonly renderingMode = "2d" as const;
  private map: MlMap | null = null;
  private programs: Record<"walls" | "roofs" | "laid", Program> | null = null;
  private picture: Copy | null = null;
  private empty: WebGLVertexArrayObject | null = null;
  private cast: Cast | null = null;
  /** By the tile's own bytes: a tile that came again has others. */
  private kept = new Map<ArrayBuffer, Kept>();
  private drawn = false;
  /** How much of them is there, 0 to 1, and when that was worked out. */
  private there = 0;
  private looked = 0;

  /** Where the buildings on the map come from. */
  constructor(
    private readonly source: string,
    private readonly layer: string,
    /** Less motion is wanted: they come and go at once. */
    private readonly still: () => boolean,
  ) {}

  set(cast: Cast | null) {
    const [a, b] = [this.cast, cast];
    // Nobody sees a shadow move by a hundredth of the building's height: the map isn't drawn again for that.
    if (a === b || (a && b && Math.max(Math.abs(a.east - b.east), Math.abs(a.south - b.south), Math.abs(a.dark - b.dark)) < 0.01)) return;
    this.cast = cast;
    this.map?.triggerRepaint();
  }

  private readonly rests = () => this.map?.triggerRepaint();

  onAdd(map: MlMap, gl: WebGL2RenderingContext) {
    this.map = map;
    map.on("moveend", this.rests);
    this.programs = { walls: compiled(gl, WALL, THERE), roofs: compiled(gl, ROOF, THERE), laid: compiled(gl, FULL, LAID) };
    this.empty = gl.createVertexArray();
  }

  onRemove(map: MlMap, gl: WebGL2RenderingContext) {
    map.off("moveend", this.rests);
    for (const k of this.kept.values()) this.drop(gl, k);
    this.kept.clear();
    if (this.programs) for (const { program } of Object.values(this.programs)) gl.deleteProgram(program);
    if (this.picture) free(gl, this.picture);
    gl.deleteVertexArray(this.empty);
    this.programs = this.picture = this.empty = this.map = null;
  }

  private drop(gl: WebGL2RenderingContext, { buffers, walls, roofs }: Kept) {
    for (const b of buffers) gl.deleteBuffer(b);
    for (const v of [walls, roofs]) gl.deleteVertexArray(v);
  }

  private keep(gl: WebGL2RenderingContext, data: ArrayBuffer): Kept {
    let shapes = NONE;
    try {
      shapes = cityShapes(data, this.layer);
    } catch {
      // A tile nobody here can read: its buildings throw none.
    }
    const buffer = (target: number, numbers: ArrayBufferView<ArrayBuffer>) => {
      const b = gl.createBuffer();
      gl.bindBuffer(target, b);
      gl.bufferData(target, numbers, gl.STATIC_DRAW);
      return b;
    };
    const read = ({ program }: Program, name: string, n: number, of: number, from: number, each: number) => {
      const at = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, n, gl.SHORT, false, of * 2, from * 2);
      gl.vertexAttribDivisor(at, each);
    };
    const { walls: wall, roofs: roof } = this.programs!;
    const walls = gl.createVertexArray();
    gl.bindVertexArray(walls);
    const buffers = [buffer(gl.ARRAY_BUFFER, shapes.walls)];
    read(wall, "a_ends", 4, WALL_NUMBERS, 0, 1);
    read(wall, "a_heights", 2, WALL_NUMBERS, 4, 1);
    const roofs = gl.createVertexArray();
    gl.bindVertexArray(roofs);
    buffers.push(buffer(gl.ARRAY_BUFFER, shapes.roofs));
    read(roof, "a_corner", 3, ROOF_NUMBERS, 0, 0);
    buffers.push(buffer(gl.ELEMENT_ARRAY_BUFFER, shapes.triangles));
    gl.bindVertexArray(null);
    return { walls, roofs, buffers, nWalls: shapes.walls.length / WALL_NUMBERS, nCorners: shapes.triangles.length, extent: shapes.extent };
  }

  /** The buildings of the tiles that are drawn now. One new tile is read for each picture, a few milliseconds of work; the next one brings the next. */
  private shown(gl: WebGL2RenderingContext, map: MlMap): { k: Kept; x: number; y: number; z: number }[] {
    const tiles = map.style.tileManagers?.[this.source] as unknown as HousesTiles | undefined;
    const out: ReturnType<CityShadows["shown"]> = [];
    const now = new Set<ArrayBuffer>();
    let read = false;
    for (const id of tiles?.getRenderableIds?.() ?? []) {
      const tile = tiles!.getTileByID?.(id);
      const [data, at] = [tile?.latestRawTileData, tile?.tileID?.canonical];
      if (!data?.byteLength || !at || now.has(data)) continue;
      now.add(data);
      let k = this.kept.get(data);
      if (!k && read) {
        map.triggerRepaint();
        continue;
      }
      if (!k) {
        read = true;
        this.kept.set(data, (k = this.keep(gl, data)));
      }
      out.push({ k, x: at.x / 2 ** at.z + (tile!.tileID!.wrap ?? 0), y: at.y / 2 ** at.z, z: at.z });
    }
    for (const [data, k] of this.kept) {
      if (now.has(data)) continue;
      this.drop(gl, k);
      this.kept.delete(data);
    }
    return out;
  }

  /** Whether any are to be drawn now. */
  private comes(map: MlMap): boolean {
    const now = performance.now();
    const passed = this.still() ? Infinity : Math.min(now - this.looked, 100);
    this.looked = now;
    const moves = map.isMoving();
    this.there = Math.min(1, Math.max(0, this.there + (moves ? -passed / GO_MS : passed / COME_MS)));
    if (!moves && this.there < 1) map.triggerRepaint();
    return this.there > 0;
  }

  prerender(gl: WebGL2RenderingContext, { defaultProjectionData }: CustomRenderMethodInput) {
    this.drawn = false;
    const { map, programs, cast } = this;
    const grown = map ? grownAt(map.getZoom()) : 0;
    if (!map || !programs || !cast || !grown || !this.comes(map)) return;
    const shown = this.shown(gl, map);
    if (!shown.length) return;
    this.picture = sized(gl, this.picture, Math.ceil(gl.drawingBufferWidth / SMALLER), Math.ceil(gl.drawingBufferHeight / SMALLER), true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.picture.frame);
    gl.viewport(0, 0, this.picture.width, this.picture.height);
    for (const what of [gl.BLEND, gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.SCISSOR_TEST]) gl.disable(what);
    gl.colorMask(true, true, true, true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const m = defaultProjectionData.mainMatrix as ArrayLike<number>;
    // Heights are in decimeters, and the map's world is 1 wide.
    const perHeight = (0.1 * grown) / (EARTH_M * Math.cos((map.getCenter().lat * Math.PI) / 180));
    for (const which of ["walls", "roofs"] as const) {
      const { program, loc } = programs[which];
      gl.useProgram(program);
      for (const { k, x, y, z } of shown) {
        const unit = 1 / 2 ** z / k.extent;
        // Worked out here, where numbers are exact enough for a street of the whole world.
        const matrix = new Float32Array(16);
        for (let i = 0; i < 4; i++) {
          matrix[i] = m[i]! * unit;
          matrix[4 + i] = m[4 + i]! * unit;
          matrix[12 + i] = m[i]! * x + m[4 + i]! * y + m[12 + i]!;
        }
        gl.uniformMatrix4fv(loc("u_matrix"), false, matrix);
        gl.uniform2f(loc("u_cast"), (cast.east * perHeight) / unit, (cast.south * perHeight) / unit);
        gl.bindVertexArray(k[which]);
        if (which === "walls") gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, k.nWalls);
        else gl.drawElements(gl.TRIANGLES, k.nCorners, gl.UNSIGNED_INT, 0);
      }
    }
    gl.bindVertexArray(null);
    this.drawn = true;
  }

  render(gl: WebGL2RenderingContext) {
    if (!this.drawn || !this.programs || !this.picture || !this.cast) return;
    const { program, loc } = this.programs.laid;
    gl.useProgram(program);
    gl.disable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.picture.texture);
    gl.uniform1i(loc("u_shadows"), 0);
    gl.uniform2f(loc("u_dot"), 1 / gl.drawingBufferWidth, 1 / gl.drawingBufferHeight);
    gl.uniform1f(loc("u_dark"), this.cast.dark * this.there);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
}
