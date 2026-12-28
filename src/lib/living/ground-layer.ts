/**
 * Draws the living map: the ground as it is right now, in two MapLibre layers.
 *
 *  - The lower one, under the map's water, roads and borders, is the land: how green it is, its hills, how wet it is and
 *    the snow on it.
 *  - The upper one, over roads and water but under the radar, is the light: night darkens what is under it and the
 *    cities shine, and the sea gets deeper away from the coast.
 *
 * Both are worked out on the graphics card from a few small pictures (./area) and where the sun is, for each pixel.
 * Nothing is loaded or prepared while the map moves, except the square pieces that come into view close in. A picture
 * that isn't there leaves its part out. On 3D terrain the same is drawn into each tile of the ground.
 */
import type { CustomLayerInterface, CustomRenderMethodInput, CustomTerrainRenderInput, Map as MlMap } from "maplibre-gl";
import { LIVING_LAND } from "../map/relief";
import { BOTTOM, COLUMNS, LEFT, PAD, PIECE, RIGHT, ROWS, TOP } from "./area";
import { compiled, free, FULL, sized, type Copy, type Program } from "./gl";
import type { Look } from "./looks";
import { DARK, DUSK, sunOverhead } from "./sun";

export const LAND_LAYER = LIVING_LAND;
export const LIGHT_LAYER = "living-light";

/** The pictures. */
export const PICTURES = ["snow", "relief", "lights", "green", "wet", "depth", "home"] as const;
export type PictureKind = (typeof PICTURES)[number];
/** Those with something to see close in. */
const DETAILS = ["snow", "relief", "lights"] as const;
/** The others are baked into two pictures of this size, the land's and the sea's. The second place in both is for the weather that is warned of. */
const BAKED = { land: ["home", null, "green", "wet"], sea: ["depth", null] } as const;
const [BAKED_W, BAKED_H] = [1024, 640];
export type PieceKind = "snow" | "relief" | "lights";
export const isPieceKind = (k: PictureKind): k is PieceKind => k === "snow" || k === "relief" || k === "lights";

const VERTEX = (prelude: string, position: string) => `#version 300 es
${prelude}
in vec2 a_pos;
out vec2 v_pos;
uniform vec4 u_cell;
out vec2 v_in;
uniform vec4 u_sun;
out float v_high;
const float HALF_TURN = 3.141592653589793;
void main() {
  v_pos = a_pos;
  float lat = atan(sinh(HALF_TURN * (1.0 - 2.0 * a_pos.y)));
  v_high = sin(lat) * u_sun.y + cos(lat) * u_sun.z * cos((a_pos.x * 2.0 - 1.0) * HALF_TURN - u_sun.x);
  // From 0 to 1 across the cell: a place on the whole map would be too coarse a number close in.
  v_in = (a_pos - u_cell.xy) / u_cell.zw;
  gl_Position = ${position};
}`;
const TILE_PRELUDE = `precision highp float;
uniform vec3 u_tile;`;
const TILE_POSITION = "vec4((a_pos * u_tile.z - u_tile.xy) * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0)";

const SOFT = `// Softly, from the 16 pixels around: with only 4 the pixels show as diamonds when a picture is drawn larger.
float soft(sampler2D from, vec2 at) {
  vec2 size = vec2(textureSize(from, 0));
  vec2 p = at * size - 0.5;
  vec2 f = fract(p);
  p -= f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  vec2 w3 = f * f * f / 6.0;
  vec2 w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1;
  vec2 b = w2 + w3;
  vec2 pa = (p - 0.5 + w1 / a) / size;
  vec2 pb = (p + 1.5 + w3 / b) / size;
  return mix(mix(texture(from, pb).r, texture(from, vec2(pa.x, pb.y)).r, a.x), mix(texture(from, vec2(pb.x, pa.y)).r, texture(from, pa).r, a.x), a.y);
}`;

const COMMON = `#version 300 es
precision highp float;
${DETAILS.map((p) => `uniform sampler2D u_${p};\nuniform vec4 u_${p}_at;`).join("\n")}
// The pictures that change slowly across the land, put together (BAKE): one look for four of them.
uniform sampler2D u_baked_land;
uniform sampler2D u_baked_sea;
uniform vec4 u_baked_at;
uniform float u_shown;
// 1 if plain ground can't be laid under the radar (./plain-under): then all of it is plain.
uniform float u_plainly;
in float v_high;
in vec2 v_pos;
in vec2 v_in;
out vec4 color;

${SOFT}
// Between the grid's corners, a degree apart, the sun's height changes evenly.
float night() { return 1.0 - smoothstep(${DARK.toFixed(3)}, ${DUSK.toFixed(3)}, v_high); }
// The pictures end softly: 1 inside, 0 at the edge of what they show.
float within() {
  vec2 p = (v_pos - vec2(${LEFT}, ${TOP})) / vec2(${RIGHT - LEFT}, ${BOTTOM - TOP});
  vec2 e = smoothstep(vec2(0.0), vec2(0.045, 0.16), p) * smoothstep(vec2(0.0), vec2(0.045, 0.07), 1.0 - p);
  return e.x * e.y;
}`;

/** One of the pictures here. Its `_at` says where the cell's corner is in it (xy) and how much of it the cell is (zw); 0: there is none, so `none` of it. */
const picture = (name: PieceKind, none: string) => `(u_${name}_at.z > 0.0 ? soft(u_${name}, u_${name}_at.xy + v_in * u_${name}_at.zw) : ${none})`;

/**
 * Puts up to four of the pictures into one. Done once for each new picture, softly and larger than most of them are, so
 * that the shaders below need a single look for all four.
 */
const BAKE = `#version 300 es
precision highp float;
uniform sampler2D u_a;
uniform sampler2D u_b;
uniform sampler2D u_c;
uniform sampler2D u_d;
// Where weather is warned of or tracked.
uniform sampler2D u_new;
uniform float u_has_new;
uniform vec4 u_there;
uniform vec4 u_none;
out vec4 color;
${SOFT}
void main() {
  vec2 at = gl_FragCoord.xy / vec2(${BAKED_W.toFixed(1)}, ${BAKED_H.toFixed(1)});
  color = mix(u_none, vec4(soft(u_a, at), soft(u_b, at), soft(u_c, at), soft(u_d, at)), u_there);
  color.g = u_has_new > 0.0 ? soft(u_new, at) : 0.0;
}`;
const LAND = `${COMMON}
uniform vec3 u_dry;
uniform vec3 u_lush;
uniform vec3 u_thin;
uniform vec3 u_deep;
uniform vec3 u_wetness;
uniform vec4 u_hills;
uniform float u_flat;
uniform vec3 u_dark;
uniform float u_nights;
uniform vec4 u_plain;
void main() {
  // Home, weather, green, wet.
  vec4 slow = texture(u_baked_land, u_baked_at.xy + v_in * u_baked_at.zw);
  float edge = slow.r * u_shown;
  if (edge <= 0.004) discard;
  float green = slow.b;
  vec3 land = mix(u_dry, u_lush, smoothstep(0.18, 0.62, green));
  float relief = (${picture("relief", "0.5")} * 2.0 - 1.0) * (1.0 - u_flat * max(slow.g, u_plainly));
  float wet = slow.a;
  float snow = ${picture("snow", "0.0")};
  land *= mix(vec3(1.0), u_wetness, wet);
  land *= 1.0 + relief * (relief > 0.0 ? u_hills.x : u_hills.y);
  float lies = smoothstep(0.06, 0.34, snow);
  vec3 white = mix(u_thin, u_deep, smoothstep(0.3, 0.9, snow));
  white *= 1.0 + relief * (relief > 0.0 ? u_hills.z : u_hills.w);
  // Thin snow lets the ground through.
  land = mix(land, white, lies);
  float gives = max(slow.g, u_plainly);
  land = mix(land, land * u_dark, u_nights * night() * (1.0 - 0.95 * gives));
  // Around warnings and tracked storms the ground is nearly as plain as it always was.
  land = mix(land, u_plain.rgb, u_plain.a * gives);
  color = vec4(clamp(land, 0.0, 1.0), 1.0) * edge;
}`;

const LIGHT = `${COMMON}
uniform vec4 u_shade;
uniform vec4 u_glow;
uniform vec3 u_dusk;
uniform float u_keeps;
uniform float u_near;
uniform vec3 u_close;
uniform vec4 u_sea;
void main() {
  vec2 slow = u_baked_at.z > 0.0 ? texture(u_baked_sea, u_baked_at.xy + v_in * u_baked_at.zw).rg : vec2(0.0);
  float gives = max(slow.g, u_plainly);
  float dark = night() * u_shown * (1.0 - u_close.z * gives);
  float inside = within();
  float lights = dark > 0.0 ? pow(max(0.0, ${picture("lights", "0.0")}), u_glow.a) * inside * (1.0 - 0.95 * gives) : 0.0;
  float deep = slow.r * inside * u_shown;
  // What stays of the map under it, and what is added.
  float stays = mix(1.0, u_shade.a, dark) * (1.0 - u_sea.a * deep);
  // Close in a whole screen can be city: there it's a glimmer, and its streets have the lamps.
  float bright = mix(1.0, u_close.x, u_near);
  lights = mix(lights, lights * sqrt(lights), u_near);
  vec3 added = u_shade.rgb * dark * (1.0 - lights) + u_sea.rgb * deep * (1.0 - 0.6 * dark);
  added += u_glow.rgb * lights * bright * dark;
  // Dusk is a warm line that moves with the sun.
  added += u_dusk * 4.0 * dark * (1.0 - dark);
  // On a dark map bright places aren't darkened as much, so streets in them stay clear. On a light one they take on the lamps' color.
  stays = mix(stays, mix(u_keeps, u_close.y, u_near), min(1.0, lights * 1.4) * dark);
  if (dark <= 0.0 && deep <= 0.0) discard;
  color = vec4(added, stays);
}`;

/** A layer as it was worked out for the picture before. */
const AS_BEFORE = `#version 300 es
precision highp float;
uniform sampler2D u_made;
out vec4 color;
void main() { color = texelFetch(u_made, ivec2(gl_FragCoord.xy), 0); }`;

/** For the test: nothing there can compile them. */
export const SHADERS = { BAKE, LAND, LIGHT };

type Rect = readonly [x: number, y: number, w: number, h: number];
interface Cell {
  rect: Rect;
  /** "column-row", inside the area. */
  piece: string | null;
}

/** The world in rectangles: the pieces, and four around them that have no pictures. */
const CELLS: readonly Cell[] = [
  ...Array.from({ length: COLUMNS * ROWS }, (_, i): Cell => {
    const [c, r] = [i % COLUMNS, Math.floor(i / COLUMNS)];
    return { rect: [LEFT + c * PIECE, TOP + r * PIECE, PIECE, PIECE], piece: `${c}-${r}` };
  }),
  ...([[0, 0, 1, TOP], [0, BOTTOM, 1, 1 - BOTTOM], [0, TOP, LEFT, BOTTOM - TOP], [RIGHT, TOP, 1 - RIGHT, BOTTOM - TOP]] as const).map((rect): Cell => ({ rect, piece: null })),
];
/** Of each cell: this many squares to a side, so that it bends with the globe. */
const STEPS = 4;
const WIDE = 48;

export class GroundLayers {
  private map: MlMap | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private programs = new Map<string, Program>();
  private far = new Map<PictureKind, { image: ImageBitmap; texture: WebGLTexture | null }>();
  private near = new Map<string, { image: ImageBitmap; texture: WebGLTexture | null }>();
  private corners: { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; from: number[]; count: number[] } | null = null;
  private baked: { land: WebGLTexture; sea: WebGLTexture; frame: WebGLFramebuffer } | null = null;
  /** A picture has come or gone since they were baked. */
  private stale = true;
  private weather: { image: ImageBitmap } | null = null;
  private failed = false;
  private revision = 1;

  constructor(
    private look: Look,
    /** What time it is for the sun. */
    private time: number,
  ) {}

  private layer(id: string, land: boolean): CustomLayerInterface {
    return {
      id,
      type: "custom",
      onAdd: (_, gl) => {
        this.gl = gl as WebGL2RenderingContext;
      },
      // Off the map's own picture: before anything of it is drawn.
      prerender: (gl) =>
        this.safely(() => this.bake(gl as WebGL2RenderingContext)),
      render: (gl, args) => this.safely(() => this.draw(gl as WebGL2RenderingContext, land, args)),
      renderToTerrainTile: (gl, tile) => this.safely(() => this.drawTile(gl as WebGL2RenderingContext, land, tile)),
      terrainTileRevision: 1,
    };
  }
  private readonly land = this.layer(LAND_LAYER, true);
  private readonly light = this.layer(LIGHT_LAYER, false);

  attach(map: MlMap, underLand: string | undefined, underLight: () => string | undefined) {
    this.map = map;
    map.on("webglcontextlost", this.forget);
    map.addLayer(this.land, underLand);
    this.underLight = underLight;
    this.lit();
  }

  detach(alive: boolean) {
    const { map, gl } = this;
    if (!map) return;
    map.off("webglcontextlost", this.forget);
    if (alive) {
      for (const id of [LAND_LAYER, LIGHT_LAYER]) if (map.getLayer(id)) map.removeLayer(id);
      if (gl) {
        for (const p of [...this.far.values(), ...this.near.values()]) gl.deleteTexture(p.texture);
        for (const p of this.programs.values()) gl.deleteProgram(p.program);
        this.freeBaked(gl);
        for (const { made } of Object.values(this.kept)) if (made) free(gl, made);
        if (this.corners) {
          gl.deleteVertexArray(this.corners.vao);
          gl.deleteBuffer(this.corners.buffer);
        }
      }
    }
    for (const p of [...this.far.values(), ...this.near.values()]) p.image.close();
    this.weather?.image.close();
    this.weather = null;
    this.far.clear();
    this.near.clear();
    this.forget();
    this.map = this.gl = null;
  }

  private underLight: () => string | undefined = () => undefined;
  /** The upper layer is only there for looks that have a night. */
  private lit() {
    const map = this.map!;
    const there = !!map.getLayer(LIGHT_LAYER);
    if (this.look.light && !there) map.addLayer(this.light, this.underLight());
    else if (!this.look.light && there) map.removeLayer(LIGHT_LAYER);
  }

  setLook(look: Look) {
    this.look = look;
    if (this.map) this.lit();
    this.changed();
  }
  private plainly = false;
  /** All of the ground as it always was: on a device or map where the radar can't have plain ground of its own (./plain-under). */
  setPlainly(plainly: boolean) {
    if (plainly === this.plainly) return;
    this.plainly = plainly;
    this.changed();
  }

  setTime(time: number) {
    this.time = time;
    this.changed();
  }

  /** A picture of the whole area, or none any more. */
  setPicture(kind: PictureKind, image: ImageBitmap | null) {
    const old = this.far.get(kind);
    if (old) {
      if (old.texture) this.gl?.deleteTexture(old.texture);
      old.image.close();
    }
    if (image) this.far.set(kind, { image, texture: null });
    else this.far.delete(kind);
    if (!isPieceKind(kind)) this.stale = true;
    this.changed();
  }
  /** Where weather is warned of or tracked right now (./weather), in the same area; null: nowhere. */
  setWeather(image: ImageBitmap | null) {
    if (!image && !this.weather) return;
    this.weather?.image.close();
    this.weather = image && { image };
    this.stale = true;
    this.changed();
  }
  /** One of its square pieces: `kind/column-row`. */
  setPiece(key: string, image: ImageBitmap | null) {
    const old = this.near.get(key);
    if (old) {
      if (old.texture) this.gl?.deleteTexture(old.texture);
      old.image.close();
    }
    if (image) this.near.set(key, { image, texture: null });
    else if (!this.near.delete(key)) return;
    this.changed();
  }
  get works() {
    return !this.failed;
  }

  private changed() {
    this.revision++;
    this.land.terrainTileRevision = this.light.terrainTileRevision = this.revision;
    this.map?.triggerRepaint();
  }

  private readonly forget = () => {
    this.programs.clear();
    this.corners = null;
    this.baked = null;
    for (const k of Object.values(this.kept)) Object.assign(k, { view: "", made: null, holds: false });
    this.stale = true;
    for (const p of [...this.far.values(), ...this.near.values()]) p.texture = null;
  };

  /** An exception in here would stop the whole map drawing: the ground is left as it always was instead, and it's said once. */
  private safely(draw: () => void) {
    if (this.failed) return;
    try {
      draw();
    } catch (e) {
      this.failed = true;
      console.error("The living map:", e);
      this.map?.triggerRepaint();
    }
  }

  /**
   * Each layer as it was made for the map as it stands: while the radar's loop plays, the ground is the same in every
   * picture, and is worked out once. While the map moves it's drawn as it comes.
   */
  private kept = { land: { view: "", made: null as Copy | null, holds: false }, light: { view: "", made: null as Copy | null, holds: false } };
  private draw(gl: WebGL2RenderingContext, land: boolean, args: CustomRenderMethodInput) {
    if (!this.baked) return;
    const kept = this.kept[land ? "land" : "light"];
    const [width, height] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const d = args.defaultProjectionData;
    const view = [this.revision, width, height, ...d.mainMatrix, ...d.fallbackMatrix, d.projectionTransition].join();
    if (view !== kept.view) {
      kept.view = view;
      kept.holds = false;
      this.paint(gl, land, args);
      return;
    }
    if (!kept.holds) {
      const target = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
      kept.made = sized(gl, kept.made, width, height, true);
      // A part without a picture reads from nothing, and not from what is drawn into just now: that would draw nothing at all.
      for (let unit = DETAILS.length + 1; unit >= 0; unit--) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, kept.made.frame);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, true, true);
      // Where nothing is drawn all of the map stays: in the land's alpha that is 0, in the light's 1.
      gl.clearColor(0, 0, 0, land ? 0 : 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.paint(gl, land, args, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.viewport(0, 0, width, height);
      kept.holds = true;
    }
    const program = this.program(gl, "as before", FULL, AS_BEFORE);
    gl.useProgram(program.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, kept.made!.texture);
    gl.uniform1i(program.loc("u_made"), 0);
    this.blend(gl, land, true);
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private paint(gl: WebGL2RenderingContext, land: boolean, args: CustomRenderMethodInput, alone = false) {
    const d = args.defaultProjectionData;
    const { variantName, vertexShaderPrelude, define } = args.shaderData;
    const program = this.program(gl, `${land}${variantName}`, VERTEX(`${vertexShaderPrelude}\n${define}`, "projectTile(a_pos)"), land ? LAND : LIGHT);
    gl.useProgram(program.program);
    gl.uniformMatrix4fv(program.loc("u_projection_matrix"), false, d.mainMatrix);
    gl.uniform4f(program.loc("u_projection_tile_mercator_coords"), ...d.tileMercatorCoords);
    gl.uniform4f(program.loc("u_projection_clipping_plane"), ...d.clippingPlane);
    gl.uniform1f(program.loc("u_projection_transition"), d.projectionTransition);
    gl.uniformMatrix4fv(program.loc("u_projection_fallback_matrix"), false, d.fallbackMatrix);
    const b = this.map!.getBounds();
    const y = (lat: number) => (1 - Math.asinh(Math.tan((Math.min(85, Math.max(-85, lat)) * Math.PI) / 180)) / Math.PI) / 2;
    this.cells(gl, program, land, true, alone, [(b.getWest() + 180) / 360, y(b.getNorth()), (b.getEast() + 180) / 360, y(b.getSouth())]);
  }

  private drawTile(gl: WebGL2RenderingContext, land: boolean, { tileID: { canonical } }: CustomTerrainRenderInput) {
    const program = this.program(gl, `${land} tile`, VERTEX(TILE_PRELUDE, TILE_POSITION), land ? LAND : LIGHT);
    const n = 2 ** canonical.z;
    gl.useProgram(program.program);
    gl.uniform3f(program.loc("u_tile"), canonical.x, canonical.y, n);
    this.cells(gl, program, land, false, false, [canonical.x / n, canonical.y / n, (canonical.x + 1) / n, (canonical.y + 1) / n]);
  }

  private cells(gl: WebGL2RenderingContext, program: Program, land: boolean, flat: boolean, alone: boolean, [x0, y0, x1, y1]: readonly [number, number, number, number]) {
    const at = this.grid(gl);
    const sun = sunOverhead(this.time);
    gl.uniform4f(program.loc("u_sun"), sun.lon, Math.sin(sun.lat), Math.cos(sun.lat), 0);
    // Close in the map's own parks and towns show through the land.
    const zoom = this.map!.getZoom();
    gl.uniform1f(program.loc("u_shown"), land ? 1 - 0.45 * Math.min(1, Math.max(0, (zoom - 10) / 3)) : 1);
    for (const [name, value] of Object.entries(land ? this.look.land : this.look.light!)) {
      if (typeof value === "number") gl.uniform1f(program.loc(`u_${name}`), value);
      else if (value.length === 4) gl.uniform4f(program.loc(`u_${name}`), ...(value as [number, number, number, number]));
      else gl.uniform3f(program.loc(`u_${name}`), ...(value as [number, number, number]));
    }
    gl.uniform1f(program.loc("u_near"), Math.min(1, Math.max(0, (zoom - 5.5) / 3)));
    gl.uniform1f(program.loc("u_nights"), this.look.light ? 1 : 0);
    gl.uniform1f(program.loc("u_flat"), this.look.light ? 0 : 1);
    gl.uniform1f(program.loc("u_plainly"), this.plainly ? 1 : 0);
    if (!this.baked) return;
    DETAILS.forEach((kind, unit) => gl.uniform1i(program.loc(`u_${kind}`), unit));
    (["land", "sea"] as const).forEach((name, i) => {
      gl.uniform1i(program.loc(`u_baked_${name}`), DETAILS.length + i);
      gl.activeTexture(gl.TEXTURE0 + DETAILS.length + i);
      gl.bindTexture(gl.TEXTURE_2D, this.baked![name]);
    });
    this.blend(gl, land, flat);
    if (alone) gl.disable(gl.BLEND);
    gl.bindVertexArray(at.vao);
    CELLS.forEach(({ rect: [x, y, w, h], piece }, i) => {
      if (land && !piece) return;
      if (x > x1 || x + w < x0 || y > y1 || y + h < y0) return;
      gl.uniform4f(program.loc("u_cell"), x, y, w, h);
      const [c, r] = piece ? (piece.split("-").map(Number) as [number, number]) : [0, 0];
      gl.uniform4f(program.loc("u_baked_at"), c / COLUMNS, r / ROWS, piece ? 1 / COLUMNS : 0, piece ? 1 / ROWS : 0);
      DETAILS.forEach((kind, unit) => this.place(gl, program, kind, unit, piece));
      gl.drawArrays(gl.TRIANGLES, at.from[i]!, at.count[i]!);
    });
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  private blend(gl: WebGL2RenderingContext, land: boolean, flat: boolean) {
    for (const test of [gl.STENCIL_TEST, gl.CULL_FACE]) gl.disable(test);
    // A flat map draws its water first, and depth keeps it over the land, as MapLibre has set it for this layer. A tile of
    // 3D terrain is drawn from the ground up.
    if (!land || !flat) gl.disable(gl.DEPTH_TEST);
    gl.colorMask(true, true, true, true);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    if (land) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // Added to what stays of the map. What is opaque stays so.
    else gl.blendFuncSeparate(gl.ONE, gl.SRC_ALPHA, gl.ZERO, gl.ONE);
  }

  /** Binds a picture and says which part of it the cell shows: the cell's own piece, else the picture of the whole area. */
  private place(gl: WebGL2RenderingContext, program: Program, kind: PieceKind, unit: number, piece: string | null) {
    const loc = program.loc(`u_${kind}_at`);
    if (!loc) return;
    const own = piece ? this.near.get(`${kind}/${piece}`) : undefined;
    const from = piece ? (own ?? this.far.get(kind)) : undefined;
    if (!from) return void gl.uniform4f(loc, 0, 0, 0, 0);
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (from.texture) gl.bindTexture(gl.TEXTURE_2D, from.texture);
    else from.texture = upload(gl, from.image);
    if (own) {
      const n = own.image.width;
      gl.uniform4f(loc, PAD / n, PAD / n, 1 - (2 * PAD) / n, 1 - (2 * PAD) / n);
    } else {
      const [c, r] = piece!.split("-").map(Number) as [number, number];
      gl.uniform4f(loc, c / COLUMNS, r / ROWS, 1 / COLUMNS, 1 / ROWS);
    }
  }

  /** Only when something has changed: a few times when the map opens, then every quarter of an hour at most. */
  private bake(gl: WebGL2RenderingContext) {
    if (this.baked && !this.stale) return;
    const program = this.program(gl, "bake", FULL, BAKE);
    const empty = () => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, BAKED_W, BAKED_H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      settle(gl);
      return t;
    };
    gl.activeTexture(gl.TEXTURE0);
    this.baked ??= { land: empty(), sea: empty(), frame: gl.createFramebuffer()! };
    gl.useProgram(program.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.baked.frame);
    gl.viewport(0, 0, BAKED_W, BAKED_H);
    for (const test of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.BLEND, gl.SCISSOR_TEST]) gl.disable(test);
    gl.colorMask(true, true, true, true);
    gl.bindVertexArray(null);
    const none: Partial<Record<PictureKind, number>> = { green: 0.32 };
    for (const name of ["land", "sea"] as const) {
      const kinds: readonly (PictureKind | null)[] = BAKED[name];
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.baked[name], 0);
      const at = (i: number) => (kinds[i] ? this.far.get(kinds[i]!) : undefined);
      ["a", "b", "c", "d"].forEach((letter, i) => {
        gl.uniform1i(program.loc(`u_${letter}`), i);
        gl.activeTexture(gl.TEXTURE0 + i);
        const from = at(i);
        gl.bindTexture(gl.TEXTURE_2D, null);
        if (from) from.texture = upload(gl, from.image);
      });
      gl.uniform4f(program.loc("u_there"), at(0) ? 1 : 0, at(1) ? 1 : 0, at(2) ? 1 : 0, at(3) ? 1 : 0);
      gl.uniform4f(program.loc("u_none"), ...([0, 1, 2, 3].map((i) => (kinds[i] ? none[kinds[i]!] : 0) ?? 0) as [number, number, number, number]));
      gl.uniform1i(program.loc("u_new"), 4);
      gl.uniform1f(program.loc("u_has_new"), this.weather ? 1 : 0);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, null);
      const weather = this.weather && upload(gl, this.weather.image);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.deleteTexture(weather);
      for (const i of [0, 1, 2, 3]) {
        const from = at(i);
        if (from?.texture) gl.deleteTexture(from.texture);
        if (from) from.texture = null;
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE0);
    this.stale = false;
  }
  private freeBaked(gl: WebGL2RenderingContext) {
    if (!this.baked) return;
    gl.deleteTexture(this.baked.land);
    gl.deleteTexture(this.baked.sea);
    gl.deleteFramebuffer(this.baked.frame);
    this.baked = null;
  }

  private grid(gl: WebGL2RenderingContext) {
    if (this.corners) return this.corners;
    const points: number[] = [];
    const [from, count]: [number[], number[]] = [[], []];
    for (const { rect: [x, y, w, h], piece } of CELLS) {
      const n = piece ? STEPS : WIDE;
      from.push(points.length / 2);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const [a, b, c, d] = [x + (w * i) / n, y + (h * j) / n, x + (w * (i + 1)) / n, y + (h * (j + 1)) / n];
          points.push(a, b, c, b, a, d, c, b, c, d, a, d);
        }
      count.push(points.length / 2 - from.at(-1)!);
    }
    const vao = gl.createVertexArray()!;
    const buffer = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return (this.corners = { vao, buffer, from, count });
  }

  private program(gl: WebGL2RenderingContext, name: string, vertex: string, fragment: string): Program {
    let made = this.programs.get(name);
    if (!made) this.programs.set(name, (made = compiled(gl, vertex, fragment)));
    return made;
  }
}

/** Only one of the three colors is kept: the pictures are gray. */
function upload(gl: WebGL2RenderingContext, image: ImageBitmap): WebGLTexture {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, image);
  settle(gl);
  return texture;
}
function settle(gl: WebGL2RenderingContext) {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}
