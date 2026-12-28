/**
 * Draws our own radar map (joined.ts): the scans of several radars side by side, straight from their gates, with
 * NOAA's map wherever they have nothing to say.
 *
 * Two MapLibre layers, one below NOAA's radar pictures and one above them:
 *  - The lower one keeps a copy of what the map looks like without radar.
 *  - The upper one puts that back where our radars see, also where they see that there's nothing, and draws them on it.
 *    So NOAA's map stays loaded and shows by itself through every gap, and can fade over to ours and back.
 *
 * The scans are added up in a picture of their own first: every radar with a weight that goes from 1 to 0 across its
 * border, over SOFT_KM to each side. Divided by the sum of the weights that is one soft map, whichever radars meet
 * where. Every pixel is taken back to the radar's gates, `motion` away from where it is now, as joined-view.ts does
 * for the value under the pointer.
 *
 * On 3D terrain the same two are drawn into each tile of the ground (MapLibre's renderToTerrainTile).
 */
import type { CustomLayerInterface, CustomRenderMethodInput, CustomTerrainRenderInput, Map as MlMap } from "maplibre-gl";
import { R_EARTH_KM } from "../pro/nexrad/sweep";
import { NOAA_REFLECTIVITY, scaleColor } from "../pro/scales";
import { HIDDEN, levelDbz, LOWEST_LEVEL } from "./joined";
import { JOINED_LAYER, UNDER_ALL } from "./joined-basics";
import { movedKm, SOFT_KM, TELLS_CELL, type LoadedScan } from "./joined-view";
import { safeColor } from "./safe-colors";

const UNDER_LAYER = "joined-radar-under";
/** What NOAA's pictures are called on the map (layer-manager.ts). */
const RADAR_PICTURE = /^radar-(lyr|sweeps)-/;

/** From NOAA's map to ours and back. */
const FADE_MS = 260;
/** Scans of the rest of the loop that go on the graphics card per picture drawn; those on screen all do at once. */
const UPLOADS = 2;

const SECTORS = 72;
const RINGS = 10;

const DEG = Math.PI / 180;

/** Colour of each level, as in NOAA's map; `safe`: in the colour-blind safe colours, as that is then too. */
export function levelPalette(safe: boolean): Uint8Array {
  const out = new Uint8Array(256 * 4);
  for (let level = 0; level < 256; level++) out.set([...((safe ? safeColor(levelDbz(level)) : scaleColor(NOAA_REFLECTIVITY, levelDbz(level))) ?? [0, 0, 0]), 255], level * 4);
  return out;
}

/**
 * A radar's own area as a fan of triangles from the radar: per corner where it is on the map (Web Mercator, 0 to 1) and
 * how far east and north of the radar (km, by distance and bearing). Across such small triangles the second is linear
 * in the first to within 20 m, so a pixel needs no spherical geometry.
 */
export function fanOf({ site, border, piece }: Pick<LoadedScan, "site" | "border" | "piece">): Float32Array {
  const n = border.km.length;
  // Its first radial doesn't start at north.
  const first = (piece.azimuths[0]! / 3600) * n;
  const lat = site.lat * DEG;
  const out = new Float32Array((SECTORS + 1) * (RINGS + 1) * 4);
  let o = 0;
  for (let s = 0; s <= SECTORS; s++) {
    const az = (s / SECTORS) * 2 * Math.PI;
    // Out to the furthest of the border in the sectors beside it, and a chord's sagitta more.
    let far = 0;
    const from = Math.floor(((s - 1.2) / SECTORS) * n - first);
    const to = Math.ceil(((s + 1.2) / SECTORS) * n - first);
    for (let r = from; r <= to; r++) far = Math.max(far, border.km[((r % n) + n) % n]!);
    far = (far + SOFT_KM + 1) / Math.cos(Math.PI / SECTORS);
    for (let k = 0; k <= RINGS; k++, o += 4) {
      const km = (far * k) / RINGS;
      const c = km / R_EARTH_KM;
      const la = Math.asin(Math.sin(lat) * Math.cos(c) + Math.cos(lat) * Math.sin(c) * Math.cos(az));
      const lo = Math.atan2(Math.sin(az) * Math.sin(c) * Math.cos(lat), Math.cos(c) - Math.sin(lat) * Math.sin(la));
      out[o] = (site.lon + lo / DEG + 180) / 360;
      out[o + 1] = (1 - Math.log(Math.tan(Math.PI / 4 + la / 2)) / Math.PI) / 2;
      out[o + 2] = km * Math.sin(az);
      out[o + 3] = km * Math.cos(az);
    }
  }
  return out;
}

/** The fans' triangles: the same for all of them. */
function fanTriangles(): Uint16Array {
  const out: number[] = [];
  for (let s = 0; s < SECTORS; s++) {
    for (let k = 0; k < RINGS; k++) {
      const a = s * (RINGS + 1) + k;
      const b = a + RINGS + 1;
      out.push(a, a + 1, b + 1);
      // The first ring starts in one point.
      if (k > 0) out.push(a, b + 1, b);
    }
  }
  return Uint16Array.from(out);
}

const FAN_VERTEX = (prelude: string, position: string) => `#version 300 es
${prelude}
in vec2 a_pos;
in vec2 a_km;
out vec2 v_km;
void main() {
  v_km = a_km;
  gl_Position = ${position};
}`;

const TILE_PRELUDE = `precision highp float;
uniform vec3 u_tile;`;
// The tile's south-west corner is (-1, -1).
const TILE_POSITION = "vec4((a_pos * u_tile.z - u_tile.xy) * vec2(2.0, -2.0) + vec2(-1.0, 1.0), 0.0, 1.0)";

const FAN_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D u_levels;
uniform highp sampler2D u_radials;
uniform sampler2D u_tells;
uniform vec4 u_beam;
uniform float u_first;
uniform vec2 u_moved;
uniform float u_weight;
uniform bool u_smooth;
in vec2 v_km;
out vec4 sum;
const float KA = ${((4 / 3) * R_EARTH_KM).toFixed(4)};
int radials;
// How much a gate without echo counts here: less towards where the radar can't tell.
float dry;

// Gate (whole numbers are the middles) and radial (whole numbers are the edges) of a place.
vec2 polar(vec2 km) {
  float phi = length(km) / KA;
  float gate = (KA * sin(phi) / cos(u_beam.x + phi) - u_beam.y) / u_beam.z;
  float turn = degrees(atan(km.x, km.y)) - u_first;
  return vec2(gate, fract(turn / 360.0) * float(radials));
}

int around(int r) { return r < 0 ? r + radials : r >= radials ? r - radials : r; }

// x: dBZ, y: there's echo, z: the radar can tell.
vec3 look(int radial, int gate) {
  radial = around(radial);
  if (gate < 0 || float(gate) >= texelFetch(u_radials, ivec2(radial, 0), 0).z) return vec3(0.0);
  int level = int(texelFetch(u_levels, ivec2(gate, radial), 0).r);
  if (level == ${HIDDEN}) return vec3(0.0);
  return level < ${LOWEST_LEVEL} ? vec3(0.0, 0.0, dry) : vec3(float(level) * 0.5 - 33.0, 1.0, 1.0);
}

vec3 weighed(vec3 seen, float w) { return vec3(seen.x * w, seen.yz * w); }

void main() {
  radials = textureSize(u_radials, 0).x;
  float r = polar(v_km).y - 0.5;
  int r0 = int(floor(r));
  vec4 border = mix(texelFetch(u_radials, ivec2(around(r0), 0), 0), texelFetch(u_radials, ivec2(around(r0 + 1), 0), 0), fract(r));
  float weight = clamp(0.5 + (border.x - length(v_km)) * border.y / ${(2 * SOFT_KM).toFixed(2)}, 0.0, 1.0) * u_weight;
  if (weight <= 0.0) discard;
  vec2 p = polar(v_km - u_moved);
  float tells = max(0.0, 2.0 * texture(u_tells, vec2((p.x + 0.5) / float(${TELLS_CELL.gates} * textureSize(u_tells, 0).x), p.y / float(radials))).r - 1.0);
  dry = tells * tells;
  vec3 seen;
  if (u_smooth) {
    vec2 f = vec2(p.x, p.y - 0.5);
    ivec2 i = ivec2(floor(f));
    vec2 t = fract(f);
    seen = weighed(look(i.y, i.x), (1.0 - t.x) * (1.0 - t.y)) + weighed(look(i.y, i.x + 1), t.x * (1.0 - t.y))
         + weighed(look(i.y + 1, i.x), (1.0 - t.x) * t.y) + weighed(look(i.y + 1, i.x + 1), t.x * t.y);
  } else {
    seen = look(int(floor(p.y)), int(floor(p.x + 0.5)));
  }
  sum = vec4(seen * weight, 0.0);
}`;

const FULL_VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0), 0.0, 1.0);
}`;

const FULL_FRAGMENT = `#version 300 es
precision highp float;
uniform highp sampler2D u_sum;
uniform sampler2D u_under;
uniform sampler2D u_colors;
uniform float u_opacity;
uniform float u_shown;
uniform bool u_clear;
out vec4 color;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  vec4 sum = texelFetch(u_sum, at, 0);
  // Half a radar is a whole border: past the last one it goes over to NOAA's map.
  float covers = clamp(2.0 * sum.z, 0.0, 1.0) * u_shown;
  if (covers <= 0.0) discard;
  if (u_clear) {
    color = vec4(0.0, 0.0, 0.0, covers);
    return;
  }
  float echo = sum.y / sum.z * u_opacity;
  vec3 paint = sum.y > 0.0 ? texture(u_colors, vec2((sum.x / sum.y * 2.0 + 66.5) / 256.0, 0.5)).rgb : vec3(0.0);
  vec4 picture = vec4(paint, 1.0) * echo + texelFetch(u_under, at, 0) * (1.0 - echo);
  color = vec4(picture.rgb, UNDER_ALPHA) * covers;
}`;

interface Program {
  program: WebGLProgram;
  loc: (name: string) => WebGLUniformLocation | null;
}

interface Uploaded {
  levels: WebGLTexture;
  radials: WebGLTexture;
  tells: WebGLTexture;
  vao: WebGLVertexArrayObject;
  corners: WebGLBuffer;
}

/** A picture to draw into, or to copy one into. */
interface Canvas {
  texture: WebGLTexture;
  frame: WebGLFramebuffer | null;
  width: number;
  height: number;
}

const POS = 0;
const KM = 1;

export class JoinedLayer {
  private map: MlMap | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private programs = new Map<string, Program | null>();
  private uploaded = new Map<string, Uploaded>();
  private triangles: { buffer: WebGLBuffer; count: number } | null = null;
  private colors: WebGLTexture | null = null;
  private sum: Canvas | null = null;
  private under: Canvas | null = null;
  /** Null until it's tried: whether this device can add up the scans at all. */
  private able: boolean | null = null;
  private failed = false;

  private scans: readonly LoadedScan[] = [];
  private keep: readonly LoadedScan[] = [];
  private at = 0;
  /** Storms are moved to `at` from where the radars saw them. */
  private move = true;
  private on = false;
  /** There's nothing left to show, but it's still fading out with what it had. */
  private leaving = false;
  private opacity = 0.85;
  private smooth = true;
  private safe = false;
  /** How much of ours shows over NOAA's, 0 to 1, and when that was worked out; no time: a fade that's yet to begin. */
  private shown = 0;
  private shownAt: number | null = null;
  /** Radars that came into view while ours was up fade in by themselves: when each did. */
  private since = new Map<string, number>();
  /** What the picture of all scans was drawn for. */
  private summed: { revision: number; view: number[] } | null = null;
  private revision = 1;

  /** Drawing with a layer that isn't on the map any more does nothing. */
  private readonly below: CustomLayerInterface = {
    id: UNDER_LAYER,
    type: "custom",
    render: (gl) => this.safely(() => this.drawsNow() && this.copy(gl, gl.drawingBufferWidth, gl.drawingBufferHeight)),
    renderToTerrainTile: (gl, tile) => this.safely(() => this.drawsNow() && this.copy(gl, tile.width, tile.height)),
    terrainTileRevision: 1,
  };
  private readonly above: CustomLayerInterface = {
    id: JOINED_LAYER,
    type: "custom",
    onAdd: (_, gl) => {
      this.gl = gl;
    },
    prerender: (gl, args) => this.safely(() => this.prepare(gl, args)),
    render: (gl) => this.safely(() => this.drawsNow() && this.summed && this.paint(gl, false)),
    renderToTerrainTile: (gl, tile) => this.safely(() => this.drawsNow() && this.drawTile(gl, tile)),
    terrainTileRevision: 1,
  };

  /** Whether this device can draw it (known after the first try). */
  get works(): boolean {
    return this.able !== false && !this.failed;
  }

  /** Put the two layers around NOAA's radar pictures; `slot`: the layer those lie under. */
  attach(map: MlMap, slot: string) {
    this.map = map;
    map.on("webglcontextlost", this.forget);
    map.on("idle", this.restore);
    this.slot = slot;
    this.place();
  }
  private slot = "";

  private place() {
    const map = this.map!;
    const order = map.getLayersOrder();
    const end = order.indexOf(this.slot);
    const first = order.findIndex((id) => RADAR_PICTURE.test(id));
    if (first >= 0 && first < end) {
      // Something of another kind between the pictures (snow, waves) would be hidden with them: it goes on top.
      for (const id of order.slice(first, end)) if (!RADAR_PICTURE.test(id)) map.moveLayer(id, this.slot);
    }
    const now = map.getLayersOrder();
    const last = now.findLastIndex((id) => RADAR_PICTURE.test(id));
    map.addLayer(this.above, last >= 0 && last < now.indexOf(this.slot) ? now[last + 1] : end >= 0 ? this.slot : undefined);
    map.addLayer(this.below, first >= 0 && first < end ? now.find((id) => RADAR_PICTURE.test(id)) : JOINED_LAYER);
  }

  detach(alive: boolean) {
    const map = this.map;
    if (!map) return;
    map.off("webglcontextlost", this.forget);
    map.off("idle", this.restore);
    if (alive) {
      this.freeAll();
      for (const id of [UNDER_LAYER, JOINED_LAYER]) if (map.getLayer(id)) map.removeLayer(id);
    }
    this.forget();
    this.map = null;
    this.gl = null;
  }

  /** What's on screen: the scans of one moment. After `turn`: none, once it's off, means that it goes when it has faded. */
  show(scans: readonly LoadedScan[], at: number) {
    this.leaving = !scans.length && !this.on && this.shown > 0 && this.scans.length > 0;
    if (this.leaving) return;
    if (at === this.at && scans.length === this.scans.length && scans.every((s, i) => s.key === this.scans[i]!.key)) return;
    const now = performance.now();
    const before = this.since;
    this.since = new Map(scans.map(({ site }) => [site.id, before.get(site.id) ?? (this.on && this.shown > 0 && this.scans.length ? now : 0)]));
    this.scans = scans;
    this.at = at;
    this.changed();
  }

  /** The scans of the whole loop: they go on the graphics card ahead of time, and everything else leaves it. */
  hold(scans: readonly LoadedScan[]) {
    this.keep = scans;
    const keys = new Set([...scans, ...this.scans].map((s) => s.key));
    for (const [key, u] of this.uploaded) if (!keys.has(key)) this.free(key, u);
    this.map?.triggerRepaint();
  }

  /** Ours over NOAA's (true) or NOAA's alone. It fades from one to the other. */
  turn(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    this.shownAt = null;
    this.changed();
  }

  setOpacity(opacity: number) {
    if (opacity === this.opacity) return;
    this.opacity = opacity;
    this.changed();
  }

  setSmooth(smooth: boolean) {
    if (smooth === this.smooth) return;
    this.smooth = smooth;
    this.changed();
  }

  setMove(move: boolean) {
    if (move === this.move) return;
    this.move = move;
    this.changed();
  }

  /** The colour-blind safe colours in place of NOAA's. */
  setSafe(safe: boolean) {
    if (safe === this.safe) return;
    this.safe = safe;
    // Made anew with the next picture.
    if (this.colors) this.gl?.deleteTexture(this.colors);
    this.colors = null;
    this.changed();
  }

  /** How many scans are on the graphics card, and how many bytes those and the pictures they're added up in take. */
  get held(): { scans: number; bytes: number } {
    let bytes = (this.sum ? this.sum.width * this.sum.height * 8 : 0) + (this.under ? this.under.width * this.under.height * 4 : 0);
    for (const s of new Set([...this.keep, ...this.scans])) if (this.uploaded.has(s.key)) bytes += s.piece.data.length + s.tells.share.length;
    return { scans: this.uploaded.size, bytes };
  }

  private changed() {
    this.revision++;
    // The ground's tiles are drawn anew.
    this.above.terrainTileRevision = this.below.terrainTileRevision = this.revision;
    this.map?.triggerRepaint();
  }

  /** An exception in here would stop the whole map drawing: ours is left out instead, and it's said once. */
  private safely(draw: () => unknown) {
    if (this.failed) return;
    try {
      draw();
    } catch (e) {
      this.failed = true;
      console.error("Our own radar map:", e);
      this.map?.triggerRepaint();
    }
  }

  private terrain() {
    return !!this.map?.getTerrain();
  }

  /**
   * Take the fade to where it is by now; true until it's done. It begins with its first picture, however long that took
   * to come. In 3D every step would draw the whole ground anew: there it's at once.
   */
  private fade(): boolean {
    const now = performance.now();
    const goal = this.on ? 1 : 0;
    const step = this.terrain() ? 1 : (now - (this.shownAt ?? now)) / FADE_MS;
    this.shown = this.on ? Math.min(1, this.shown + step) : Math.max(0, this.shown - step);
    this.shownAt = now;
    return this.shown !== goal;
  }

  private drawsNow() {
    return this.able === true && this.shown > 0 && this.scans.length > 0;
  }

  private prepare(gl: WebGL2RenderingContext, args: CustomRenderMethodInput) {
    this.able ??= !!(gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float"));
    if (!this.able) return;
    if (this.fade()) this.map?.triggerRepaint();
    else if (this.leaving) {
      this.leaving = false;
      this.scans = [];
      this.hold(this.keep);
    }

    for (const s of this.scans) this.upload(gl, s);
    let more = UPLOADS;
    for (const s of this.keep) {
      if (this.uploaded.has(s.key)) continue;
      if (more-- <= 0) {
        this.map?.triggerRepaint();
        break;
      }
      this.upload(gl, s);
    }
    if (this.terrain() || !this.drawsNow()) return;

    const d = args.defaultProjectionData;
    const view = [gl.drawingBufferWidth, gl.drawingBufferHeight, ...d.mainMatrix, ...d.fallbackMatrix, ...d.clippingPlane, d.projectionTransition];
    const growing = this.growing();
    const same = this.summed?.revision === this.revision && this.summed.view.every((v, i) => v === view[i]);
    if (same && !growing) return;
    if (growing) this.map?.triggerRepaint();
    const { variantName, vertexShaderPrelude, define } = args.shaderData;
    const program = this.program(gl, variantName, FAN_VERTEX(`${vertexShaderPrelude}\n${define}`, "projectTile(a_pos)"), FAN_FRAGMENT);
    if (!program) return;
    gl.useProgram(program.program);
    gl.uniformMatrix4fv(program.loc("u_projection_matrix"), false, d.mainMatrix);
    gl.uniform4f(program.loc("u_projection_tile_mercator_coords"), ...d.tileMercatorCoords);
    gl.uniform4f(program.loc("u_projection_clipping_plane"), ...d.clippingPlane);
    gl.uniform1f(program.loc("u_projection_transition"), d.projectionTransition);
    gl.uniformMatrix4fv(program.loc("u_projection_fallback_matrix"), false, d.fallbackMatrix);
    this.addUp(gl, program, gl.drawingBufferWidth, gl.drawingBufferHeight, this.scans);
    this.summed = { revision: growing ? -1 : this.revision, view };
  }

  private growing() {
    const now = performance.now();
    for (const t of this.since.values()) if (now - t < FADE_MS) return true;
    return false;
  }

  private drawTile(gl: WebGL2RenderingContext, { tileID: { canonical }, width, height }: CustomTerrainRenderInput) {
    const program = this.program(gl, "tile", FAN_VERTEX(TILE_PRELUDE, TILE_POSITION), FAN_FRAGMENT);
    if (!program) return;
    const target = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const n = 2 ** canonical.z;
    const inTile = this.scans.filter(({ site, border }) => {
      const far = (Math.max(...border.km) + SOFT_KM + 2) / (2 * Math.PI * R_EARTH_KM * Math.cos(Math.min(80, Math.abs(site.lat) + 3) * DEG));
      const x = (site.lon + 180) / 360;
      const y = (1 - Math.log(Math.tan(Math.PI / 4 + (site.lat * DEG) / 2)) / Math.PI) / 2;
      return x + far > canonical.x / n && x - far < (canonical.x + 1) / n && y + far > canonical.y / n && y - far < (canonical.y + 1) / n;
    });
    if (!inTile.length) return;
    for (const s of inTile) this.upload(gl, s);
    gl.useProgram(program.program);
    gl.uniform3f(program.loc("u_tile"), canonical.x, canonical.y, n);
    this.addUp(gl, program, width, height, inTile);
    this.summed = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, width, height);
    this.paint(gl, true);
  }

  /** Add up the scans in `sum`; the program is in use, with where on the map it draws already set. */
  private addUp(gl: WebGL2RenderingContext, program: Program, width: number, height: number, scans: readonly LoadedScan[]) {
    this.sum = this.canvas(gl, this.sum, width, height, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sum.frame);
    gl.viewport(0, 0, width, height);
    plain(gl);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform1i(program.loc("u_levels"), 0);
    gl.uniform1i(program.loc("u_radials"), 1);
    gl.uniform1i(program.loc("u_tells"), 2);
    gl.uniform1i(program.loc("u_smooth"), this.smooth ? 1 : 0);
    const now = performance.now();
    for (const { key, piece, site } of scans) {
      const u = this.uploaded.get(key);
      if (!u) continue;
      const moved = movedKm(piece, this.move ? this.at : piece.time);
      gl.uniform4f(program.loc("u_beam"), piece.elevation * DEG, piece.firstGateKm, piece.gateKm, 0);
      gl.uniform1f(program.loc("u_first"), piece.azimuths[0]! / 10);
      gl.uniform2f(program.loc("u_moved"), moved.east, moved.north);
      gl.uniform1f(program.loc("u_weight"), this.terrain() ? 1 : Math.min(1, (now - (this.since.get(site.id) ?? 0)) / FADE_MS));
      bind(gl, 0, u.levels);
      bind(gl, 1, u.radials);
      bind(gl, 2, u.tells);
      gl.bindVertexArray(u.vao);
      gl.drawElements(gl.TRIANGLES, this.triangles!.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Keep what's drawn so far, before the radar pictures come. */
  private copy(gl: WebGL2RenderingContext, width: number, height: number) {
    this.under = this.canvas(gl, this.under, width, height, false);
    bind(gl, 0, this.under.texture);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
  }

  /** The picture of all scans over the map. */
  private paint(gl: WebGL2RenderingContext, tile: boolean) {
    // A tile of the ground may be see-through, and so is an empty picture; the map itself never is.
    const through = tile || !!this.map?.getLayer(UNDER_ALL);
    const program = this.program(gl, through ? "paint-through" : "paint", FULL_VERTEX, FULL_FRAGMENT.replace("UNDER_ALPHA", through ? "picture.a" : "1.0"));
    this.colors ??= texture(gl, 256, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, levelPalette(this.safe), gl.LINEAR);
    if (!program || !this.sum || !this.under || !this.colors) return;
    gl.useProgram(program.program);
    plain(gl);
    bind(gl, 0, this.sum.texture);
    bind(gl, 1, this.under.texture);
    bind(gl, 2, this.colors);
    gl.uniform1i(program.loc("u_sum"), 0);
    gl.uniform1i(program.loc("u_under"), 1);
    gl.uniform1i(program.loc("u_colors"), 2);
    gl.uniform1f(program.loc("u_opacity"), this.opacity);
    gl.uniform1f(program.loc("u_shown"), this.shown);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.bindVertexArray(null);
    if (through) {
      gl.uniform1i(program.loc("u_clear"), 1);
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.blendFunc(gl.ONE, gl.ONE);
    } else {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.uniform1i(program.loc("u_clear"), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  }

  private upload(gl: WebGL2RenderingContext, scan: LoadedScan) {
    if (this.uploaded.has(scan.key)) return;
    if (!this.triangles) {
      const list = fanTriangles();
      const buffer = gl.createBuffer()!;
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, list, gl.STATIC_DRAW);
      this.triangles = { buffer, count: list.length };
    }
    const { piece: p, border, tells } = scan;
    const radials = new Float32Array(p.nRadials * 4);
    for (let r = 0; r < p.nRadials; r++) radials.set([border.km[r]!, border.slope[r]!, p.ends[r]!, 0], r * 4);
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, fanOf(scan), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(POS);
    gl.vertexAttribPointer(POS, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(KM);
    gl.vertexAttribPointer(KM, 2, gl.FLOAT, false, 16, 8);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.triangles.buffer);
    gl.bindVertexArray(null);
    const soft = texture(gl, tells.gates, tells.radials, gl.R8, gl.RED, gl.UNSIGNED_BYTE, tells.share, gl.LINEAR);
    // All around: the last radial has the first beside it.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    this.uploaded.set(scan.key, {
      tells: soft,
      levels: texture(gl, p.nGates, p.nRadials, gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE, p.data, gl.NEAREST),
      radials: texture(gl, p.nRadials, 1, gl.RGBA32F, gl.RGBA, gl.FLOAT, radials, gl.NEAREST),
      vao,
      corners,
    });
  }

  private canvas(gl: WebGL2RenderingContext, old: Canvas | null, width: number, height: number, sums: boolean): Canvas {
    if (old && old.width === width && old.height === height) return old;
    if (old) freeCanvas(gl, old);
    const t = sums ? texture(gl, width, height, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.NEAREST) : texture(gl, width, height, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.NEAREST);
    let frame: WebGLFramebuffer | null = null;
    if (sums) {
      frame = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) this.able = false;
    }
    return { texture: t, frame, width, height };
  }

  private program(gl: WebGL2RenderingContext, name: string, vertex: string, fragment: string): Program | null {
    const known = this.programs.get(name);
    if (known !== undefined) return known;
    const program = gl.createProgram()!;
    const shaders = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([type, source]) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, source);
      gl.compileShader(s);
      gl.attachShader(program, s);
      return s;
    });
    gl.bindAttribLocation(program, POS, "a_pos");
    gl.bindAttribLocation(program, KM, "a_km");
    gl.linkProgram(program);
    const linked = gl.getProgramParameter(program, gl.LINK_STATUS) as boolean;
    if (!linked && !gl.isContextLost()) {
      console.error("Our own radar map:", gl.getProgramInfoLog(program), ...shaders.map((s) => gl.getShaderInfoLog(s)));
      this.able = false;
    }
    for (const s of shaders) gl.deleteShader(s);
    const where = new Map<string, WebGLUniformLocation | null>();
    const loc = (uniform: string) => {
      if (!where.has(uniform)) where.set(uniform, gl.getUniformLocation(program, uniform));
      return where.get(uniform)!;
    };
    const made = linked ? { program, loc } : null;
    this.programs.set(name, made);
    return made;
  }

  /** The graphics card dropped everything (a driver reset, too many maps open). MapLibre doesn't bring a custom layer back. */
  private readonly forget = () => {
    this.programs.clear();
    this.uploaded.clear();
    this.triangles = null;
    this.colors = this.sum = this.under = null;
    this.summed = null;
  };

  private readonly restore = () => {
    if (this.map && !this.map.getLayer(JOINED_LAYER)) this.place();
  };

  private free(key: string, u: Uploaded) {
    const gl = this.gl;
    if (gl) {
      gl.deleteTexture(u.levels);
      gl.deleteTexture(u.radials);
      gl.deleteTexture(u.tells);
      gl.deleteVertexArray(u.vao);
      gl.deleteBuffer(u.corners);
    }
    this.uploaded.delete(key);
  }

  private freeAll() {
    const gl = this.gl;
    if (!gl) return;
    for (const [key, u] of this.uploaded) this.free(key, u);
    for (const p of this.programs.values()) if (p) gl.deleteProgram(p.program);
    if (this.triangles) gl.deleteBuffer(this.triangles.buffer);
    if (this.colors) gl.deleteTexture(this.colors);
    for (const c of [this.sum, this.under]) if (c) freeCanvas(gl, c);
  }
}

/** Nothing MapLibre had set gets in the way of a flat picture. It sets its own again afterwards. */
function plain(gl: WebGL2RenderingContext) {
  gl.disable(gl.DEPTH_TEST);
  gl.disable(gl.STENCIL_TEST);
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.CULL_FACE);
  gl.colorMask(true, true, true, true);
}

function bind(gl: WebGL2RenderingContext, unit: number, t: WebGLTexture) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, t);
}

function freeCanvas(gl: WebGL2RenderingContext, c: Canvas) {
  gl.deleteTexture(c.texture);
  if (c.frame) gl.deleteFramebuffer(c.frame);
}

function texture(gl: WebGL2RenderingContext, w: number, h: number, internal: number, format: number, type: number, pixels: ArrayBufferView | null, filter: number): WebGLTexture {
  const align = gl.getParameter(gl.UNPACK_ALIGNMENT) as number;
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, pixels);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, align);
  return t;
}
