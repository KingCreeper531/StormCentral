/**
 * The dark map from afar at night: blue land and the lights of its towns, for the radar map only
 * (components/map/layers/night-layer decides when).
 *
 * The map stays as black as it was, and the radar is drawn on that. How much covers it is read from the picture's alpha,
 * so no list of echoes or lines is needed. Four MapLibre layers, bottom to top:
 *  - Below the radar one sets the alpha to nothing. Whatever draws after it raises that again.
 *  - Above the radar one keeps a small copy of it.
 *  - Below the warnings one sets it to nothing again: roads and names in between have no rim of black.
 *  - Above the warnings one adds the blue and the lights, only where neither rain nor a warning's line was drawn and a little away from them.
 * So every echo lies on black with a rim of black around it, exactly as on the black map, whatever its color. No blue
 * could do that by itself: one that takes less than a tenth from the faintest colors can't be told from black.
 */
import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from "maplibre-gl";
import type { BBox, LatLon, PolygonalGeometry } from "../geo";
import { compiled, free, FULL, sized, type Copy, type Program } from "../living/gl";
import { UNDER_ALL } from "../radar/joined-basics";
import { DARK_LAND } from "./style";

export const NIGHT_LAND = "#0d182b";
export const NIGHT = { rain: "night-rain", clear: "night-clear", land: "night-land" } as const;
/** Full until the first zoom, black from the second, where the lights end too: nobody who looks at a storm from near by pays for this. */
export const LAND_FADE = [7, 8] as const;
/** The lights come, are there, are still there, are gone. */
export const LIGHTS_FADE = [4.4, 5, 7.2, 8] as const;
/** Warm like lamps, and so dim that no place is as bright as the dot in its middle or passes for rain (night-land.test). */
export const NIGHT_LIGHT = { color: "#ffc98c", most: 0.42 } as const;
/** Tilted this far the land gets black again, long before the horizon comes in. */
const TILT = [30, 50] as const;
const COME_MS = 900;
/** So far around an echo it stays black, in points of the screen. */
const RIM = 2.5;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
/** 0 to 1 between two values. */
export const between = (v: number, from: number, to: number) => Math.min(1, Math.max(0, (v - from) / (to - from)));

/** Four places around are enough on so small a picture, and this is what costs the most. */
const AROUND = [[0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]] as const;
const AROUND_IT = `#version 300 es
precision mediump float;
uniform sampler2D u_drawn;
uniform vec2 u_rim;
out vec4 color;
void main() {
  vec2 at = gl_FragCoord.xy / vec2(textureSize(u_drawn, 0));
  float there = texture(u_drawn, at).a;
${AROUND.map(([x, y]) => `  there = max(there, texture(u_drawn, at + u_rim * vec2(${x.toFixed(1)}, ${y.toFixed(1)})).a);`).join("\n")}
  color = vec4(there);
}`;
/** The warnings into the rain's picture. From afar an advisory's line hardly covers anything, and the wash over an area a tenth: both count in full, so neither blue nor light gets into an area or changes its color. */
const LINES = `#version 300 es
precision mediump float;
uniform sampler2D u_drawn;
out vec4 color;
void main() {
  color = vec4((texture(u_drawn, gl_FragCoord.xy / vec2(textureSize(u_drawn, 0))).a - 0.02) * 10.0);
}`;
const LAND = `#version 300 es
precision mediump float;
uniform sampler2D u_there;
uniform vec2 u_size;
uniform vec3 u_blue;
uniform float u_opacity;
out vec4 color;
void main() {
  float there = texture(u_there, gl_FragCoord.xy / u_size).a;
  color = vec4(u_blue * (1.0 - clamp(there / (0.25 * u_opacity) - 1.0, 0.0, 1.0)), 1.0);
}`;
const TOWNS = `#version 300 es
uniform mat4 u_matrix;
uniform float u_scale;
in vec4 a_town;
out float v_light;
void main() {
  gl_Position = u_matrix * vec4(a_town.xy, 0.0, 1.0);
  gl_PointSize = a_town.z * u_scale;
  v_light = a_town.w;
}`;
const LIGHT = `#version 300 es
precision mediump float;
uniform sampler2D u_there;
uniform vec2 u_size;
uniform vec3 u_light;
in float v_light;
out vec4 color;
void main() {
  float near = max(0.0, 1.0 - 2.0 * length(gl_PointCoord - 0.5));
  float there = texture(u_there, gl_FragCoord.xy / u_size).a;
  color = vec4(u_light * (v_light * near * near * (1.0 - smoothstep(0.05, 0.25, there))), 0.0);
}`;

export interface Town {
  lon: number;
  lat: number;
  people: number;
}
type Box = readonly [west: number, south: number, east: number, north: number];
const boxes = new WeakMap<object, Box>();
function boxOf(g: PolygonalGeometry): Box {
  let box = boxes.get(g);
  if (!box) {
    let [w, s, e, n] = [180, 90, -180, -90];
    for (const poly of g.type === "Polygon" ? [g.coordinates] : g.coordinates)
      for (const [x, y] of poly[0] ?? []) [w, s, e, n] = [Math.min(w, x!), Math.min(s, y!), Math.max(e, x!), Math.max(n, y!)];
    boxes.set(g, (box = [w, s, e, n]));
  }
  return box;
}
/** Whether any of these areas is in the view, or as far away as the view is wide: a move gets no farther before it's asked again. */
export function anyNear(areas: readonly PolygonalGeometry[], { west, south, east, north }: BBox): boolean {
  const [x, y] = [east - west, north - south];
  return areas.some((g) => {
    const [w, s, e, n] = boxOf(g);
    return e >= west - x && w <= east + x && n >= south - y && s <= north + y;
  });
}

const WORLD = 512;
const across = (lon: number) => (lon + 180) / 360;
const down = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
/** How wide a town's light is at zoom 6, in points, and how that grows. */
const widthOf = (people: number) => 8 + 13 * (Math.log10(Math.max(500, people)) - 2.7);
const growth = (zoom: number) => 2 ** ((zoom - 6) * 0.75);
/** Half of a report's square and a little. */
const SIGN = 9;
/** The towns whose light touches none of these signs at this zoom: many are half see-through, and would look lit. */
export function clearOf(towns: readonly Town[], signs: readonly LatLon[], zoom: number): Town[] {
  const size = WORLD * 2 ** zoom;
  const at = signs.map((p) => [across(p.lon) * size, down(p.lat) * size] as const);
  return towns.filter((t) => {
    const [x, y, far] = [across(t.lon) * size, down(t.lat) * size, (widthOf(t.people) * growth(zoom)) / 2 + SIGN];
    return !at.some(([u, v]) => Math.abs(u - x) < far && Math.abs(v - y) < far);
  });
}

/** Per town: where (0 to 1 around the world), how wide its light is at zoom 6 in points, and how bright. */
export function lightsOf(towns: readonly Town[]): Float32Array<ArrayBuffer> {
  return new Float32Array(
    towns.flatMap(({ lon, lat, people }) => {
      const size = Math.log10(Math.max(500, people)) - 2.7;
      return [across(lon), down(lat), widthOf(people), NIGHT_LIGHT.most * Math.min(1, 0.45 + 0.2 * size)];
    }),
  );
}

export class NightLand {
  private map: MlMap | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private programs: { around: Program; lines: Program; land: Program; lights: Program } | null = null;
  /** The rain and the warnings, small: at half the size, and at half of that where a point is two pixels wide or more. */
  private rain: Copy | null = null;
  private lines: Copy | null = null;
  private half: Copy | null = null;
  private there: Copy | null = null;
  private buffer: WebGLBuffer | null = null;
  private array: WebGLVertexArrayObject | null = null;
  private towns: ReturnType<typeof lightsOf> = new Float32Array();
  private fresh = false;
  private open = false;
  private failed = false;
  private opacity = 1;
  private warned = true;
  private since: number | null = null;

  /** `failed`: it can't be done here, and the land is black. */
  constructor(private readonly told: (failed: true) => void) {}

  private readonly below: CustomLayerInterface = {
    id: UNDER_ALL,
    type: "custom",
    prerender: (gl) => this.safely(() => this.prepare(gl as WebGL2RenderingContext)),
    render: (gl) => this.safely(() => this.begin(gl as WebGL2RenderingContext)),
  };
  private readonly others: CustomLayerInterface[] = [
    { id: NIGHT.rain, type: "custom", render: (gl) => this.safely(() => this.keep(gl as WebGL2RenderingContext)) },
    { id: NIGHT.clear, type: "custom", render: (gl) => this.safely(() => this.open && this.warned && this.clear(gl as WebGL2RenderingContext)) },
    { id: NIGHT.land, type: "custom", render: (gl, args) => this.safely(() => this.end(gl as WebGL2RenderingContext, args)) },
  ];

  /** Below the radar and above it, below the warnings and above them: each right after one of these layers. */
  attach(map: MlMap, ...after: readonly [string, string, string, string]) {
    this.map = map;
    map.on("webglcontextlost", this.forget);
    const next = (id: string) => {
      const order = map.getLayersOrder();
      return order[order.indexOf(id) + 1];
    };
    // The lowest one last: without the others it does nothing.
    this.others.forEach((layer, i) => map.addLayer(layer, next(after[i + 1]!)));
    map.addLayer(this.below, next(after[0]));
  }

  detach(alive: boolean) {
    const { map, gl } = this;
    if (!map) return;
    map.off("webglcontextlost", this.forget);
    if (alive) {
      for (const id of [UNDER_ALL, ...Object.values(NIGHT)]) if (map.getLayer(id)) map.removeLayer(id);
      if (gl) {
        for (const c of [this.rain, this.lines, this.half, this.there]) if (c) free(gl, c);
        if (this.programs) for (const p of Object.values(this.programs)) gl.deleteProgram(p.program);
        gl.deleteBuffer(this.buffer);
        gl.deleteVertexArray(this.array);
      }
    }
    this.forget();
    this.map = this.gl = null;
  }

  setTowns(towns: readonly Town[]) {
    this.towns = lightsOf(towns);
    this.fresh = true;
    this.map?.triggerRepaint();
  }

  /** The radar's, 0 to 1. */
  setOpacity(opacity: number) {
    this.opacity = opacity;
    this.map?.triggerRepaint();
  }

  /** Whether there are warnings to look for: without any, that part is left out. */
  setWarned(warned: boolean) {
    this.warned = warned;
    this.map?.triggerRepaint();
  }

  private readonly forget = () => {
    this.programs = this.rain = this.lines = this.half = this.there = this.buffer = this.array = null;
    this.open = false;
    this.fresh = true;
  };

  private safely(draw: () => void) {
    if (this.failed) return;
    try {
      draw();
    } catch (e) {
      this.failed = true;
      console.error("The dark map's land:", e);
      this.told(true);
    }
  }

  /** How blue, 0 to 1, by zoom and tilt, and coming up softly at first. */
  private strength() {
    this.since ??= performance.now();
    const come = between(performance.now() - this.since, 0, COME_MS);
    if (come < 1) this.map!.triggerRepaint();
    return Math.max(0.01, come) * (1 - between(this.map!.getZoom(), ...LAND_FADE)) * (1 - between(this.map!.getPitch(), ...TILT));
  }

  /** Everything that may fail is tried before the picture is changed. */
  private prepare(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.open = false;
    if (this.programs) return;
    // No smaller copy can be taken of a picture with smoothed edges: MapLibre has none unless it's asked for.
    if (gl.getContextAttributes()?.antialias) throw new Error("The map's edges are smoothed");
    const programs = { around: compiled(gl, FULL, AROUND_IT), lines: compiled(gl, FULL, LINES), land: compiled(gl, FULL, LAND), lights: compiled(gl, TOWNS, LIGHT) };
    if (gl.isContextLost()) return;
    this.buffer = gl.createBuffer();
    this.array = gl.createVertexArray();
    this.programs = programs;
  }

  private begin(gl: WebGL2RenderingContext) {
    if (!this.programs || !this.map?.getLayer(NIGHT.land) || !this.strength()) return;
    this.clear(gl);
    this.open = true;
  }

  private clear(gl: WebGL2RenderingContext) {
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(false, false, false, true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.colorMask(true, true, true, true);
  }

  private keep(gl: WebGL2RenderingContext) {
    if (this.open) this.rain = this.small(gl, this.rain);
  }

  /** The map as it is now, small. Each pixel is the average of four, twice, so no echo falls between them. */
  private small(gl: WebGL2RenderingContext, old: Copy | null): Copy {
    const target = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    gl.disable(gl.SCISSOR_TEST);
    const less = (from: { frame: WebGLFramebuffer | null; width: number; height: number }, last: Copy | null) => {
      const to = sized(gl, last, Math.ceil(from.width / 2), Math.ceil(from.height / 2), true);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.frame);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.frame);
      gl.blitFramebuffer(0, 0, from.width, from.height, 0, 0, to.width, to.height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      return to;
    };
    const whole = { frame: target, width: gl.drawingBufferWidth, height: gl.drawingBufferHeight };
    const to = this.map!.getPixelRatio() < 1.5 ? less(whole, old) : less((this.half = less(whole, this.half)), old);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    return to;
  }

  private end(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    if (!this.open || !this.programs || !this.rain) return;
    this.open = false;
    const { around, lines, land, lights } = this.programs;
    const map = this.map!;
    const [width, height, ratio, strength] = [gl.drawingBufferWidth, gl.drawingBufferHeight, map.getPixelRatio(), this.strength()];
    const target = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    for (const test of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.BLEND]) gl.disable(test);
    gl.bindVertexArray(null);
    const { rain } = this;
    if (this.warned) {
      this.lines = this.small(gl, this.lines);
      // Both in one: whichever covers more.
      gl.bindFramebuffer(gl.FRAMEBUFFER, rain.frame);
      gl.viewport(0, 0, rain.width, rain.height);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.lines.texture);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.useProgram(lines.program);
      gl.uniform1i(lines.loc("u_drawn"), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.BLEND);
    }
    const there = (this.there = sized(gl, this.there, rain.width, rain.height, true));
    gl.bindFramebuffer(gl.FRAMEBUFFER, there.frame);
    gl.viewport(0, 0, there.width, there.height);
    gl.useProgram(around.program);
    gl.bindTexture(gl.TEXTURE_2D, rain.texture);
    gl.uniform1i(around.loc("u_drawn"), 0);
    gl.uniform2f(around.loc("u_rim"), (RIM * ratio) / width, (RIM * ratio) / height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, width, height);
    gl.bindTexture(gl.TEXTURE_2D, there.texture);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    // The first one also puts the alpha back for all of the map.
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ZERO);
    const black = rgb(DARK_LAND);
    const blue = rgb(NIGHT_LAND).map((v, i) => (v - black[i]!) * strength) as [number, number, number];
    gl.useProgram(land.program);
    gl.uniform1i(land.loc("u_there"), 0);
    gl.uniform2f(land.loc("u_size"), width, height);
    gl.uniform3f(land.loc("u_blue"), ...blue);
    gl.uniform1f(land.loc("u_opacity"), this.opacity);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const zoom = map.getZoom();
    const lit = Math.min(between(zoom, LIGHTS_FADE[0], LIGHTS_FADE[1]), 1 - between(zoom, LIGHTS_FADE[2], LIGHTS_FADE[3])) * strength;
    if (lit > 0 && this.towns.length) {
      gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
      gl.useProgram(lights.program);
      gl.bindVertexArray(this.array);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
      if (this.fresh) {
        gl.bufferData(gl.ARRAY_BUFFER, this.towns, gl.STATIC_DRAW);
        const at = gl.getAttribLocation(lights.program, "a_town");
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 0, 0);
        this.fresh = false;
      }
      gl.uniformMatrix4fv(lights.loc("u_matrix"), false, args.defaultProjectionData.mainMatrix as Float32Array);
      gl.uniform1f(lights.loc("u_scale"), ratio * growth(zoom));
      gl.uniform1i(lights.loc("u_there"), 0);
      gl.uniform2f(lights.loc("u_size"), width, height);
      gl.uniform3f(lights.loc("u_light"), ...(rgb(NIGHT_LIGHT.color).map((v) => v * lit) as [number, number, number]));
      gl.drawArrays(gl.POINTS, 0, this.towns.length / 4);
      gl.bindVertexArray(null);
    }
    gl.disable(gl.BLEND);
  }
}
