import type { CustomLayerInterface, CustomRenderMethodInput, GeoJSONSource, Map as MlMap } from "maplibre-gl";
import { allPieces, edgesOf, TIERS, type Edge, type View } from "@/lib/map/ground-outline";
import { buildings3dBefore } from "@/lib/map/buildings-3d";
import { parseColor } from "@/lib/map-mark-colors";
import { compiled, type Program } from "@/lib/living/gl";
import { NEAR, WARNINGS_SRC } from "./warnings-style";

/** Named as the map's own: it isn't what the buildings look for as weather (lib/map/weather-in-view). */
export const GROUND_OUTLINE = "terrain-ground-outline";
/**
 * From this tilt on they grow out of the lines on the ground, and are as wide everywhere as seen from above GROWS degrees
 * further: on terrain a slope soon hides a line, on flat ground one far off gets thin first, and then breaks into dashes,
 * which mean "not official" here.
 */
const FROM = { terrain: 15, flat: 50 } as const;
const GROWS = 10;
const grown = (map: MlMap) => Math.min(1, Math.max(0, (map.getPitch() - (map.getTerrain()?.exaggeration ? FROM.terrain : FROM.flat)) / GROWS));
/** A piece of the edge is about this long on the screen, pixels. */
const PIECE_PX = 10;
/**
 * After this long the shapes and heights are asked for again, while the map moves too: finer ground may have come, and
 * another warning. MapLibre tells of that only once its worker has cut the tiles, which takes seconds on a busy phone.
 */
const AGAIN_MS = 500;
/** And while it moves they're set for new ground no sooner than after this. */
const SET_MS = 1500;

/** One piece is one instance: its two ends, and the line's look. */
const VERTEX = `#version 300 es
in vec3 a_from; in vec3 a_to; in vec3 a_color; in vec3 a_casing; in vec2 a_wide;
uniform mat4 u_matrix; uniform vec2 u_size; uniform float u_ratio; uniform float u_pixel; uniform float u_grown;
out vec2 v_at; flat out vec3 v_color; flat out vec3 v_casing; out vec2 v_wide; out float v_edge; flat out float v_long;
/** So wide a line on the ground is seen here, against one looked at from above: across it on the ground, then on the screen. */
float lying(vec4 p, vec2 across) {
  vec2 way = normalize(a_to.xy - a_from.xy);
  vec4 d = u_matrix * vec4(-way.y, way.x, 0.0, 0.0) * u_pixel;
  return min(2.0, abs(dot((d.xy - p.xy / p.w * d.w) / p.w * u_size * 0.5, across)) / u_ratio);
}
void main() {
  vec4 a = u_matrix * vec4(a_from, 1.0), b = u_matrix * vec4(a_to, 1.0);
  bool end = gl_VertexID > 1; float side = float(gl_VertexID % 2) * 2.0 - 1.0;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  // Behind the eye.
  if (a.w <= 0.0 || b.w <= 0.0) return;
  vec2 from = a.xy / a.w * u_size * 0.5, to = b.xy / b.w * u_size * 0.5;
  float far = length(to - from);
  vec2 along = far > 0.01 ? (to - from) / far : vec2(1.0, 0.0);
  // Never narrower than the line under it, or that would show on both sides.
  float lies = a_from.xy == a_to.xy ? 1.0 : lying(end ? b : a, vec2(-along.y, along.x));
  float wide = max(lies, mix(lies, 1.0, u_grown)) * u_ratio;
  float half_px = (a_wide.x * 0.5 + 1.5) * wide + 1.0;
  vec2 at = (end ? to + along * half_px : from - along * half_px) + vec2(-along.y, along.x) * side * half_px;
  gl_Position = vec4(at / (u_size * 0.5), 0.0, 1.0);
  v_at = vec2(end ? far + half_px : -half_px, side * half_px);
  v_color = a_color; v_casing = a_casing; v_wide = a_wide * wide; v_edge = 1.5 * wide; v_long = far;
}`;
const FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_at; flat in vec3 v_color; flat in vec3 v_casing; in vec2 v_wide; in float v_edge; flat in float v_long;
uniform float u_casing; out vec4 color;
void main() {
  // Round ends, so that pieces meet without a notch.
  float off = length(vec2(v_at.x - clamp(v_at.x, 0.0, v_long), v_at.y));
  float covers = clamp(v_wide.x * 0.5 + u_casing * v_edge - off + 0.5, 0.0, 1.0);
  if (covers <= 0.0) discard;
  // Between a tornado warning's two lines, whatever lies under it; across the round ends too, or each piece would put a dot there.
  float between = v_wide.y > 0.0 ? clamp(v_wide.y * 0.5 + 0.5 - abs(v_at.y), 0.0, 1.0) : 0.0;
  color = vec4(mix(v_color, v_casing, max(u_casing, between)) * covers, covers);
}`;
const FLOATS = 14;
const PARTS = [["a_from", 3], ["a_to", 3], ["a_color", 3], ["a_casing", 3], ["a_wide", 2]] as const;
/** The opened warning's light band, so much wider than its line (warnings-style: warn-selected). */
const BAND = 6;

const rgb = (color: string) => (parseColor(color) ?? [255, 255, 255]).slice(0, 3).map((v) => v / 255);
const mercator = (lon: number, lat: number) => [(lon + 180) / 360, (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2] as const;
const EARTH_M = 40_075_016.68;

/** The layer they go under: right over all that lies flat, and over the buildings, which find their place in the same way. */
const outlinesBefore = (map: MlMap) =>
  buildings3dBefore(map.getLayersOrder().filter((id) => id !== GROUND_OUTLINE).map((id) => ({ id, type: map.getLayer(id)?.type ?? "" })), true, true);

/** The outlines, for as long as the map can tilt. Returns how to take them away. */
export function drawOutlines(map: MlMap): () => void {
  const place = () => {
    const before = outlinesBefore(map);
    if (!map.getLayer(GROUND_OUTLINE)) return void map.addLayer(new GroundOutline(), before);
    const order = map.getLayersOrder();
    if (order[order.indexOf(GROUND_OUTLINE) + 1] !== before) map.moveLayer(GROUND_OUTLINE, before);
  };
  try {
    place();
  } catch {
    // Graphics that can't: the outline on the ground is there all the same.
    return () => {};
  }
  map.on("styledata", place);
  return () => {
    map.off("styledata", place);
    if (map.getLayer(GROUND_OUTLINE)) map.removeLayer(GROUND_OUTLINE);
  };
}

/**
 * The warnings' edges once more over 3D terrain and toward the horizon, as warnings-over-storm does for a storm in 3D: painted onto the ground,
 * the piece on the far side of a slope is gone, and what is left of the others is thin and broken. A line of the map
 * would be painted onto the ground too, so this draws them itself, at the ground's height and over all of it.
 */
export class GroundOutline implements CustomLayerInterface {
  readonly id = GROUND_OUTLINE;
  readonly type = "custom" as const;
  readonly renderingMode = "3d" as const;
  private map: MlMap | null = null;
  private program: Program | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private buffer: WebGLBuffer | null = null;
  private edges: Edge[] = [];
  private count = 0;
  private origin = [0, 0] as readonly [number, number];
  private asked = 0;
  /** When the pieces were set, and where. */
  private set = 0;
  private around: View = { west: 0, south: 0, east: 0, north: 0 };
  private made = "";
  private turn = 0;
  /** The ground's height and the opened warning, as the pieces were made for. */
  private stood = "";
  /** Where the pieces of each begin, and the end: the opened warning's band under all lines, then the tiers. */
  private groups: number[] = [];

  onAdd(map: MlMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext;
    this.map = map;
    this.program = compiled(gl, VERTEX, FRAGMENT);
    this.buffer = gl.createBuffer();
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (const [name] of PARTS) {
      const at = gl.getAttribLocation(this.program.program, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribDivisor(at, 1);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    map.on("sourcedata", this.came);
    map.on("moveend", this.anew);
    map.on("idle", this.anew);
    void this.read();
  }

  onRemove(map: MlMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext;
    map.off("sourcedata", this.came);
    map.off("moveend", this.anew);
    map.off("idle", this.anew);
    if (this.program) gl.deleteProgram(this.program.program);
    gl.deleteBuffer(this.buffer);
    gl.deleteVertexArray(this.vao);
    this.map = this.program = this.buffer = this.vao = null;
    this.count = 0;
  }

  private readonly came = (e: { sourceId?: string; sourceDataType?: string }) => {
    if (e.sourceId === WARNINGS_SRC && e.sourceDataType !== "idle") void this.read();
  };
  /** The shapes the map has now. */
  private async read() {
    const turn = ++this.turn;
    const data = await this.map?.getSource<GeoJSONSource>(WARNINGS_SRC)?.getData();
    if (turn !== this.turn || !this.map) return;
    const edges = data?.type === "FeatureCollection" ? edgesOf(data) : [];
    const others = JSON.stringify(edges) !== JSON.stringify(this.edges);
    this.edges = edges;
    // Setting the pieces costs a slow phone a picture: while the map moves only for another shape, or where none are set yet. Finer ground can wait until it rests.
    const after = !this.map.isMoving() ? AGAIN_MS : this.covers(this.map) ? Infinity : SET_MS;
    if (others || performance.now() - this.set >= after) this.anew();
  }
  private readonly anew = () => {
    if (this.place()) this.map?.triggerRepaint();
  };

  private covers(map: MlMap): boolean {
    const b = map.getBounds();
    const { west, south, east, north } = this.around;
    return b.getWest() >= west && b.getSouth() >= south && b.getEast() <= east && b.getNorth() <= north;
  }

  private standing(map: MlMap): string {
    const open = map.getLayer("warn-selected") && (map.getFilter("warn-selected") as unknown[] | undefined)?.[2];
    return `${map.getTerrain()?.exaggeration} ${typeof open === "string" ? open : ""}`;
  }

  /** The pieces in view on the ground as high as it is now. True: they're others than before. */
  private place(): boolean {
    const { map } = this;
    const gl = map?.getCanvas().getContext("webgl2");
    if (!map || !gl || !this.buffer) return false;
    this.stood = this.standing(map);
    const open = this.stood.slice(this.stood.indexOf(" ") + 1);
    const shown = grown(map) > 0 && map.getZoom() >= NEAR && this.edges.length > 0;
    const b = map.getBounds();
    const [mx, my] = [(b.getEast() - b.getWest()) * 0.1, (b.getNorth() - b.getSouth()) * 0.1];
    this.set = performance.now();
    this.around = { west: b.getWest() - mx, south: b.getSouth() - my, east: b.getEast() + mx, north: b.getNorth() + my };
    const step = (PIECE_PX * 360) / (512 * 2 ** map.getZoom());
    const inView = (edges: readonly Edge[]) => allPieces(edges, this.around, step);
    const lines = shown ? inView(this.edges.filter((e) => e.drawn)) : [];
    const band = shown && open ? inView(this.edges.filter((e) => e.whole && e.id === open).map((e) => ({ ...e, color: "#ffffff", casing: "#000000", width: e.width + BAND, gap: 0 }))) : [];
    const pieces = [...band, ...lines];
    const { lng, lat } = map.getCenter();
    const origin = mercator(lng, lat);
    const up = 1 / (EARTH_M * Math.cos((lat * Math.PI) / 180));
    const spot = (lon: number, la: number) => {
      const [x, y] = mercator(lon, la);
      return [x - origin[0], y - origin[1], (map.queryTerrainElevation([lon, la]) ?? 0) * up];
    };
    const data = new Float32Array(pieces.flatMap(({ edge, piece: [a, c, d, e] }) => [...spot(a, c), ...spot(d, e), ...rgb(edge.color), ...rgb(edge.casing), edge.width, edge.gap]));
    // The heights are measured from the middle's place: another place is another picture.
    const made = `${origin} ${data.length} ${data.reduce((s, v, i) => s + v * (1 + (i % 97)), 0)}`;
    if (made === this.made) return false;
    this.made = made;
    this.origin = origin;
    this.count = pieces.length;
    this.groups = [0, ...Array.from({ length: TIERS + 1 }, (_, tier) => band.length + lines.filter((l) => l.edge.tier < tier).length)];
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    return true;
  }

  /** Drawing begins at this piece. */
  private from(gl: WebGL2RenderingContext, piece: number) {
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    let at = piece * FLOATS;
    for (const [name, n] of PARTS) {
      gl.vertexAttribPointer(gl.getAttribLocation(this.program!.program, name), n, gl.FLOAT, false, FLOATS * 4, at * 4);
      at += n;
    }
  }

  render(context: WebGLRenderingContext | WebGL2RenderingContext, { defaultProjectionData }: CustomRenderMethodInput) {
    const gl = context as WebGL2RenderingContext;
    const { map, program } = this;
    if (!map || !program) return;
    if (performance.now() - this.asked > AGAIN_MS) {
      this.asked = performance.now();
      void this.read();
    }
    if (this.edges.length && this.stood !== this.standing(map)) this.place();
    if (!this.count || !grown(map)) return;
    // In 64 bits, before it goes to the graphics chip.
    const m = Array.from(defaultProjectionData.mainMatrix as unknown as ArrayLike<number>);
    for (let r = 0; r < 4; r++) m[12 + r] = m[r]! * this.origin[0] + m[4 + r]! * this.origin[1] + m[12 + r]!;
    gl.useProgram(program.program);
    gl.uniformMatrix4fv(program.loc("u_matrix"), false, m);
    gl.uniform2f(program.loc("u_size"), gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(program.loc("u_ratio"), map.getPixelRatio());
    gl.uniform1f(program.loc("u_pixel"), map.getPixelRatio() / (512 * 2 ** map.getZoom()));
    gl.uniform1f(program.loc("u_grown"), grown(map));
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.vao);
    this.groups.forEach((from, i) => {
      const to = this.groups[i + 1] ?? from;
      for (const casing of to > from ? [1, 0] : []) {
        gl.uniform1f(program.loc("u_casing"), casing);
        this.from(gl, from);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from);
      }
    });
    gl.bindVertexArray(null);
  }
}
