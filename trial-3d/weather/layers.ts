/**
 * Two layers of the 3D map drawn by ourselves: shadows with the hour's tint on the ground, and lit windows on the walls.
 * Both use the buildings of the tiles in view (./prisms). A new minute only changes a few numbers, no shape is made again.
 */
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from "maplibre-gl";
import { ROOF_BYTES, WALL_BYTES, type Prisms } from "./prisms";
import type { Sunlight } from "./sunlight";

const EARTH_M = 40_075_016.7;
const EXTENT = 4096;
/** The shadows are drawn this many times less sharp than the screen: a quarter of the work or less, and soft edges for free. */
const coarser = () => Math.max(2, Math.round((window.devicePixelRatio || 1) * 1.4));
/** Tiles whose windows are drawn: the ones nearest to the viewer. Further away a window is smaller than a dot. */
const WINDOW_TILES = 4;
/** Tiles kept on the graphics chip. */
const KEPT = 40;

interface Tile {
  key: string;
  z: number;
  x: number;
  y: number;
  /** Kept for the next time the layers are added: the map doesn't ask for its tiles again. */
  made: Prisms;
  buildings: number;
  metersPerUnit: number;
  walls: WebGLBuffer;
  nWalls: number;
  shadowWalls: WebGLVertexArrayObject;
  windowWalls: WebGLVertexArrayObject;
  roof: WebGLVertexArrayObject;
  roofs: WebGLBuffer;
  corners: WebGLBuffer;
  nCorners: number;
}

const SHADOW_WALL = `#version 300 es
in ivec4 a_ends; in uvec2 a_height; uniform mat4 u_matrix; uniform vec2 u_shadow;
void main() { bool far = gl_VertexID % 2 == 1; float h = float(gl_VertexID / 2 == 1 ? a_height.y : a_height.x) * 0.1;
  gl_Position = u_matrix * vec4(vec2(far ? a_ends.zw : a_ends.xy) + u_shadow * h, 0.0, 1.0); }`;
const SHADOW_ROOF = `#version 300 es
in ivec2 a_at; in uint a_top; uniform mat4 u_matrix; uniform vec2 u_shadow;
void main() { gl_Position = u_matrix * vec4(vec2(a_at) + u_shadow * float(a_top) * 0.1, 0.0, 1.0); }`;
const WHITE = `#version 300 es
precision lowp float; out vec4 color; void main() { color = vec4(1.0); }`;
const GROUND = `#version 300 es
uniform mat4 u_matrix; void main() { gl_Position = u_matrix * vec4(gl_VertexID % 2 == 1 ? 1.0 : -1.0, gl_VertexID / 2 == 1 ? 1.0 : -1.0, 0.0, 1.0); }`;
const TINT = `#version 300 es
precision mediump float; uniform sampler2D u_mask; uniform highp vec2 u_size; uniform vec4 u_lit; uniform vec4 u_shade; uniform float u_there; out vec4 color;
void main() { color = mix(u_lit, u_shade, texture(u_mask, gl_FragCoord.xy / u_size).r * u_there); }`;
const WINDOW_WALL = `#version 300 es
in ivec4 a_ends; in uvec4 a_wall; uniform mat4 u_matrix; uniform float u_out; out highp vec2 v_at; flat out highp uvec2 v_wall;
void main() { if (a_wall.w < 36u || a_wall.y < a_wall.x + 20u) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  bool far = gl_VertexID % 2 == 1; float h = float(gl_VertexID / 2 == 1 ? a_wall.y : a_wall.x) * 0.1; float l = float(a_wall.w) * 0.1;
  v_at = vec2(far ? l : 0.0, h); v_wall = uvec2(a_wall.z, a_wall.w);
  gl_Position = u_matrix * vec4(vec2(far ? a_ends.zw : a_ends.xy), h, 1.0); gl_Position.z -= u_out * gl_Position.w; }`;
// A window is about 3.6 m by 3.4 m of wall. Lights come by floors: in some floors of a building a stretch of each wall is
// lit, with a dark window here and there. Which ones goes by the building, the floor and the wall alone.
const WINDOW = `#version 300 es
precision highp float; precision highp int; in highp vec2 v_at; flat in highp uvec2 v_wall; uniform float u_share; uniform float u_glow; out vec4 color;
uint mixed(uint n) { n = (n ^ 61u) ^ (n >> 16); n *= 9u; n ^= n >> 4; n *= 0x27d4eb2du; return n ^ (n >> 15); }
float part(uint n) { return float(n & 65535u) / 65535.0; }
void main() {
  float l = float(v_wall.y) * 0.1; float across = floor(l / 3.6); if (across < 1.0) discard;
  vec2 at = vec2((v_at.x - (l - across * 3.6) * 0.5) / 3.6, (v_at.y - 0.3) / 3.4);
  vec2 wide = fwidth(at); if (at.x < 0.0 || at.x >= across || at.y < 0.0) discard;
  uvec2 cell = uvec2(at); uint floor_ = mixed(v_wall.x * 7919u + cell.y * 7717u); uint wall = mixed(floor_ + v_wall.y * 131u); uint one = mixed(wall + cell.x * 31u);
  float many = max(2.0, across * mix(0.25, 0.65, part(wall))); float from = floor(max(0.0, across - many) * part(wall >> 8));
  float lit = step(part(floor_), u_share) * step(from, float(cell.x)) * step(float(cell.x), from + many - 0.5) * step(0.18, part(one));
  vec2 in_ = fract(at) - vec2(0.5, 0.55); vec2 edge = smoothstep(vec2(0.26, 0.3) + wide * 0.5, vec2(0.26, 0.3) - wide * 0.5, abs(in_));
  float near = 1.0 - smoothstep(0.25, 0.7, max(wide.x, wide.y));
  float a = mix(u_share * 0.12, lit * edge.x * edge.y, near) * u_glow; if (a < 0.01) discard;
  float tone = part(floor_ >> 7); vec3 c = tone < 0.6 ? vec3(1.0, 0.80, 0.50) : tone < 0.9 ? vec3(1.0, 0.90, 0.72) : vec3(0.80, 0.88, 1.0);
  a *= 0.65 + 0.35 * part(one >> 5); color = vec4(mix(vec3(1.0, 0.85, 0.6), c, near) * a, a); }`;

function program(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, text);
    gl.compileShader(s);
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) ?? "A shader failed");
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
  const at: Record<string, WebGLUniformLocation> = {};
  for (let i = 0; i < n; i++) {
    const { name } = gl.getActiveUniform(p, i)!;
    at[name] = gl.getUniformLocation(p, name)!;
  }
  return { p, at };
}
type Program = ReturnType<typeof program>;

/** `m` times a shift and a scale, exact enough for the graphics chip's short numbers. */
function placed(m: ArrayLike<number>, x: number, y: number, sx: number, sy: number, sz: number): Float32Array {
  const out = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    out[i] = m[i]! * sx;
    out[4 + i] = m[4 + i]! * sy;
    out[8 + i] = m[8 + i]! * sz;
    out[12 + i] = m[i]! * x + m[4 + i]! * y + m[12 + i]!;
  }
  return out;
}

export interface CityLight {
  shadows: CustomLayerInterface;
  windows: CustomLayerInterface;
  /** A tile of buildings as it came, for the map's own source too. */
  tile: (z: number, x: number, y: number, data: ArrayBuffer) => void;
  /** `share`: in how many floors there's light, 0 to 1. 0 leaves the windows out. */
  set: (light: Sunlight, share: number) => void;
  /** For slow devices: no shadows and no windows while the map moves. */
  onlyStill: (on: boolean) => void;
  stats: () => { tiles: number; buildings: number; walls: number; makeMs: number };
  /** Where the map's camera looks: mercator coordinates (0 to 1) to the screen's (-1 to 1), from the last picture. */
  matrix: () => ArrayLike<number> | null;
}

/** `make`: `prisms` in a worker, so the map never waits for it. */
export function cityLight(make: (tile: ArrayBuffer, metersPerUnit: number) => Promise<Prisms>, ids = { shadows: "city-shadows", windows: "city-windows" }): CityLight {
  let map: MlMap | null = null;
  let gl: WebGL2RenderingContext | null = null;
  let programs: { wall: Program; roof: Program; tint: Program; window: Program } | null = null;
  let mask: { frame: WebGLFramebuffer; texture: WebGLTexture; w: number; h: number } | null = null;
  let empty: WebGLVertexArrayObject | null = null;
  let light: Sunlight | null = null;
  let share = 0;
  let still = false;
  /** How much of the shadows and windows is there, 0 to 1: they go quickly when the map moves and come back softly. */
  let there = 1;
  let looked = 0;
  const fade = () => {
    const at = performance.now();
    const passed = Math.min(100, at - looked);
    looked = at;
    const away = still && !!map?.isMoving();
    there = Math.max(0, Math.min(1, there + (away ? -passed / 120 : passed / 400)));
    if (there < 1 && !away) map?.triggerRepaint();
  };
  let drawn = { tiles: 0, buildings: 0, walls: 0 };
  let makeMs = 0;
  let last: ArrayLike<number> | null = null;
  const waiting = new Map<string, { z: number; x: number; y: number; metersPerUnit: number; made: Prisms }>();
  const tiles = new Map<string, Tile>();

  const drop = (t: Tile) => {
    if (!gl) return;
    for (const b of [t.walls, t.roofs, t.corners]) gl.deleteBuffer(b);
    for (const v of [t.shadowWalls, t.windowWalls, t.roof]) gl.deleteVertexArray(v);
  };

  /** What the worker has made goes to the graphics chip, two at most in a picture. */
  const take = (g: WebGL2RenderingContext, p: NonNullable<typeof programs>) => {
    const from = performance.now();
    let n = 0;
    for (const [key, { z, x, y, metersPerUnit, made }] of waiting) {
      if (++n > 2) break;
      waiting.delete(key);
      const buffer = (target: number, bytes: ArrayBuffer | Uint32Array<ArrayBuffer>) => {
        const b = g.createBuffer();
        g.bindBuffer(target, b);
        g.bufferData(target, bytes, g.STATIC_DRAW);
        return b;
      };
      const wallsAs = (q: Program, second: string, count: number) => {
        const vao = g.createVertexArray();
        g.bindVertexArray(vao);
        g.bindBuffer(g.ARRAY_BUFFER, walls);
        const [ends, rest] = [g.getAttribLocation(q.p, "a_ends"), g.getAttribLocation(q.p, second)];
        for (const [at, k, type, offset] of [[ends, 4, g.SHORT, 0], [rest, count, g.UNSIGNED_SHORT, 8]] as const) {
          g.enableVertexAttribArray(at);
          g.vertexAttribIPointer(at, k, type, WALL_BYTES, offset);
          g.vertexAttribDivisor(at, 1);
        }
        return vao;
      };
      g.bindVertexArray(null);
      const walls = buffer(g.ARRAY_BUFFER, made.walls);
      const shadowWalls = wallsAs(p.wall, "a_height", 2);
      const windowWalls = wallsAs(p.window, "a_wall", 4);
      const roof = g.createVertexArray();
      g.bindVertexArray(roof);
      const roofs = buffer(g.ARRAY_BUFFER, made.roofs);
      const corners = buffer(g.ELEMENT_ARRAY_BUFFER, made.corners as Uint32Array<ArrayBuffer>);
      const [at, top] = [g.getAttribLocation(p.roof.p, "a_at"), g.getAttribLocation(p.roof.p, "a_top")];
      g.enableVertexAttribArray(at);
      g.vertexAttribIPointer(at, 2, g.SHORT, ROOF_BYTES, 0);
      g.enableVertexAttribArray(top);
      g.vertexAttribIPointer(top, 1, g.UNSIGNED_SHORT, ROOF_BYTES, 4);
      g.bindVertexArray(null);
      const old = tiles.get(key);
      if (old) drop(old);
      tiles.delete(key);
      tiles.set(key, { key, z, x, y, made, buildings: made.buildings, metersPerUnit, walls, nWalls: made.nWalls, shadowWalls, windowWalls, roof, roofs, corners, nCorners: made.corners.length });
    }
    for (const [key, t] of tiles) {
      if (tiles.size <= KEPT) break;
      drop(t);
      tiles.delete(key);
    }
    if (n) makeMs = Math.max(makeMs, performance.now() - from);
    if (waiting.size) map?.triggerRepaint();
  };

  const matrixOf = (m: ArrayLike<number>, t: Tile) => {
    const size = 2 ** t.z;
    return placed(m, t.x / size, t.y / size, 1 / size / EXTENT, 1 / size / EXTENT, 1 / (size * EXTENT * t.metersPerUnit));
  };

  /** Whether any of a tile (and what its towers' shadows reach) is on the screen. */
  const seen = (m: ArrayLike<number>, t: Tile, wider: number) => {
    const size = 2 ** t.z;
    const out = [0, 0, 0, 0, 0];
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const [x, y] = [(t.x + i + (i ? wider : -wider)) / size, (t.y + j + (j ? wider : -wider)) / size];
      const [px, py, pw] = [0, 1, 3].map((k) => m[k]! * x + m[4 + k]! * y + m[12 + k]!) as [number, number, number];
      if (px < -pw) out[0]!++;
      if (px > pw) out[1]!++;
      if (py < -pw) out[2]!++;
      if (py > pw * 1.5) out[3]!++;
      if (pw <= 0) out[4]!++;
    }
    return out.every((n) => n < 4);
  };

  const shadows: CustomLayerInterface = {
    id: ids.shadows,
    type: "custom",
    renderingMode: "2d",
    onAdd(m, g) {
      map = m as MlMap;
      gl = g as WebGL2RenderingContext;
      programs = { wall: program(gl, SHADOW_WALL, WHITE), roof: program(gl, SHADOW_ROOF, WHITE), tint: program(gl, GROUND, TINT), window: program(gl, WINDOW_WALL, WINDOW) };
      empty = gl.createVertexArray();
    },
    onRemove() {
      for (const t of tiles.values()) {
        waiting.set(t.key, t);
        drop(t);
      }
      tiles.clear();
      if (gl && programs) for (const q of Object.values(programs)) gl.deleteProgram(q.p);
      if (gl && mask) {
        gl.deleteFramebuffer(mask.frame);
        gl.deleteTexture(mask.texture);
      }
      gl?.deleteVertexArray(empty);
      [map, gl, programs, mask, empty] = [null, null, null, null, null];
    },
    prerender(g_, input: CustomRenderMethodInput) {
      const g = g_ as WebGL2RenderingContext;
      if (!programs || !light) return;
      take(g, programs);
      const m = input.defaultProjectionData.mainMatrix as ArrayLike<number>;
      last = Array.from(m);
      fade();
      drawn = { tiles: 0, buildings: 0, walls: 0 };
      if (!light.shadow || !there) return;
      const [w, h] = [Math.ceil(g.drawingBufferWidth / coarser()), Math.ceil(g.drawingBufferHeight / coarser())];
      if (mask?.w !== w || mask.h !== h) {
        if (mask) {
          g.deleteFramebuffer(mask.frame);
          g.deleteTexture(mask.texture);
        }
        const texture = g.createTexture();
        g.bindTexture(g.TEXTURE_2D, texture);
        g.texStorage2D(g.TEXTURE_2D, 1, g.R8, w, h);
        for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.LINEAR);
        for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE);
        const frame = g.createFramebuffer();
        g.bindFramebuffer(g.FRAMEBUFFER, frame);
        g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, texture, 0);
        mask = { frame, texture, w, h };
      }
      g.bindFramebuffer(g.FRAMEBUFFER, mask.frame);
      g.viewport(0, 0, w, h);
      g.disable(g.BLEND);
      g.disable(g.DEPTH_TEST);
      g.disable(g.STENCIL_TEST);
      g.disable(g.CULL_FACE);
      g.disable(g.SCISSOR_TEST);
      g.colorMask(true, true, true, true);
      g.clearColor(0, 0, 0, 0);
      g.clear(g.COLOR_BUFFER_BIT);
      const inView = [...tiles.values()].filter((t) => seen(m, t, 0.3));
      const [east, south] = light.shadow;
      for (const [q, walls] of [[programs.wall, true], [programs.roof, false]] as const) {
        g.useProgram(q.p);
        for (const t of inView) {
          g.uniformMatrix4fv(q.at.u_matrix!, false, matrixOf(m, t));
          g.uniform2f(q.at.u_shadow!, east / t.metersPerUnit, south / t.metersPerUnit);
          g.bindVertexArray(walls ? t.shadowWalls : t.roof);
          if (walls) g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, t.nWalls);
          else g.drawElements(g.TRIANGLES, t.nCorners, g.UNSIGNED_INT, 0);
        }
      }
      g.bindVertexArray(null);
      drawn = { tiles: inView.length, buildings: inView.reduce((n, t) => n + t.buildings, 0), walls: inView.reduce((n, t) => n + t.nWalls, 0) };
    },
    render(g_, input: CustomRenderMethodInput) {
      const g = g_ as WebGL2RenderingContext;
      if (!programs || !light || !map || (!light.lit[3] && !light.shade[3])) return;
      // By day the tint is too faint to miss while the map moves, and it covers the whole screen.
      const faint = light.lit[3] < 0.14 ? there : 1;
      if (!there && !(faint * light.lit[3])) return;
      const { p, at } = programs.tint;
      g.useProgram(p);
      const c = map.getCenter();
      const x = c.lng / 360 + 0.5;
      const y = (1 - Math.asinh(Math.tan((c.lat * Math.PI) / 180)) / Math.PI) / 2;
      // As far as the horizon.
      g.uniformMatrix4fv(at.u_matrix!, false, placed(input.defaultProjectionData.mainMatrix as ArrayLike<number>, x, y, 0.004, 0.004, 1));
      g.uniform2f(at.u_size!, g.drawingBufferWidth, g.drawingBufferHeight);
      const many = ([r, gr, b, a]: readonly number[]) => [r! * a!, gr! * a!, b! * a!, a!] as const;
      g.uniform4f(at.u_lit!, ...many([light.lit[0], light.lit[1], light.lit[2], light.lit[3] * faint]));
      g.uniform1f(at.u_there!, there);
      g.uniform4f(at.u_shade!, ...many(light.shadow ? light.shade : light.lit));
      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_2D, light.shadow && mask ? mask.texture : null);
      g.uniform1i(at.u_mask!, 0);
      g.bindVertexArray(empty);
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      g.bindVertexArray(null);
    },
  };

  const windows: CustomLayerInterface = {
    id: ids.windows,
    type: "custom",
    renderingMode: "3d",
    render(g_, input: CustomRenderMethodInput) {
      const g = g_ as WebGL2RenderingContext;
      if (!programs || !light || !map || !share || !light.windows || light.night < 0.02 || !there) return;
      const m = input.defaultProjectionData.mainMatrix as ArrayLike<number>;
      const c = map.getCenter();
      const far = (t: Tile) => {
        const size = 2 ** t.z;
        return Math.hypot((c.lng / 360 + 0.5) * size - t.x - 0.5, ((1 - Math.asinh(Math.tan((c.lat * Math.PI) / 180)) / Math.PI) / 2) * size - t.y - 0.5);
      };
      const near = [...tiles.values()].filter((t) => seen(m, t, 0)).sort((a, b) => far(a) - far(b)).slice(0, WINDOW_TILES);
      const { p, at } = programs.window;
      g.useProgram(p);
      g.depthMask(false);
      // Only the walls that face the viewer (prisms.ts turns all rings the same way).
      g.enable(g.CULL_FACE);
      g.cullFace(g.BACK);
      g.frontFace(g.CCW);
      g.uniform1f(at.u_share!, share);
      g.uniform1f(at.u_glow!, light.night * 0.75 * there);
      g.uniform1f(at.u_out!, 0.00002);
      for (const t of near) {
        g.uniformMatrix4fv(at.u_matrix!, false, matrixOf(m, t));
        g.bindVertexArray(t.windowWalls);
        g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, t.nWalls);
      }
      g.bindVertexArray(null);
    },
  };

  return {
    shadows,
    windows,
    tile: (z, x, y, data) => {
      const size = 2 ** z;
      const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / size)));
      const metersPerUnit = (EARTH_M * Math.cos(lat)) / size / EXTENT;
      // A tile that can't be read has no shadows and windows; the map draws its houses or not.
      void make(data, metersPerUnit).then((made) => {
        waiting.set(`${z}/${x}/${y}`, { z, x, y, metersPerUnit, made });
        map?.triggerRepaint();
      }, () => {});
    },
    set: (l, s) => {
      [light, share] = [l, s];
      map?.triggerRepaint();
    },
    onlyStill: (on) => {
      still = on;
      map?.triggerRepaint();
    },
    stats: () => ({ ...drawn, makeMs }),
    matrix: () => last,
  };
}
