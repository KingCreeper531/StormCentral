/**
 * Lays plain ground under whatever the radar shows, exactly where it shows something and a little around it: a storm on
 * snow or beside a city is as clear as on the plain map, in every frame, also the first scan of it.
 *
 * Two MapLibre layers, one below everything that is painted over the ground and one above it:
 *  - The lower one keeps a copy of the map so far, and sets how much covers it (the picture's alpha) to nothing.
 *  - NOAA's radar, a single radar's, Canada's, our own map, the estimate and the forecast draw on the map as they always do.
 *  - The upper one reads from the alpha where any of them did, however it was drawn, and there it changes what shines
 *    through from the ground as it is to plain ground. The rest of the map isn't touched.
 *
 * On 3D terrain the same happens in each tile of the ground.
 *
 * Buildings in 3D on flat ground lie under the radar too, and they are no ground: a third layer right over the living
 * ground keeps a copy without them, and what was drawn since stays as it is.
 */
import type { CustomLayerInterface, Map as MlMap } from "maplibre-gl";
import { BUILDINGS_3D_ID, BUILDINGS_FROM } from "../map/buildings-3d";
import { UNDER_ALL } from "../radar/joined-basics";
import { compiled, free, FULL, sized, type Copy, type Program } from "./gl";
import type { Rgb } from "./looks";

export const OVER_ALL = "living-over-radar";
export const UNDER_HOUSES = "living-under-houses";
/** So far around an echo the ground is plain, in points of the screen: without it the last pixel of a small one is lost against snow. */
const RIM = 2.5;
/** MapLibre draws these into the tiles of 3D terrain. Any other kind between the two layers would part them. */
const FLAT = new Set(["background", "fill", "line", "raster", "hillshade", "color-relief", "custom"]);

/** Eight places around, and four halfway to them. */
const AROUND = [...Array.from({ length: 8 }, (_, i) => [i / 8, 1] as const), ...Array.from({ length: 4 }, (_, i) => [(i + 0.5) / 4, 0.5] as const)].map(([turn, far]) => [far * Math.cos(turn * 2 * Math.PI), far * Math.sin(turn * 2 * Math.PI)]);
/** What is drawn at a place or around it, on far fewer pixels. Exported for their test. */
export const AROUND_IT = `#version 300 es
precision highp float;
uniform sampler2D u_drawn;
uniform vec2 u_rim;
out vec4 color;
void main() {
  vec2 at = gl_FragCoord.xy / vec2(textureSize(u_drawn, 0));
  float there = texture(u_drawn, at).a;
${AROUND.map(([x, y]) => `  there = max(there, texture(u_drawn, at + u_rim * vec2(${x!.toFixed(4)}, ${y!.toFixed(4)})).a);`).join("\n")}
  // Faint ones too. (Nothing at all is 0.)
  color = vec4(smoothstep(0.008, 0.045, there));
}`;
/** The screen in cells: those without any radar aren't drawn at all. */
const [ACROSS, DOWN] = [24, 40];
export const CELLS = `#version 300 es
precision highp float;
uniform sampler2D u_there;
uniform float u_level;
void main() {
  int cell = gl_VertexID / 6;
  vec2 size = 1.0 / vec2(${ACROSS}.0, ${DOWN}.0);
  vec2 at = vec2(cell % ${ACROSS}, cell / ${ACROSS}) * size;
  float any = 0.0;
  for (int i = 0; i < 9; i++) any += textureLod(u_there, at + size * vec2(i % 3, i / 3) * 0.5, u_level).a;
  int corner = gl_VertexID % 6;
  vec2 p = at + size * vec2(corner == 1 || corner == 2 || corner == 4, corner == 2 || corner == 4 || corner == 5);
  gl_Position = any > 0.0 ? vec4(p * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 0.0, 1.0);
}`;
/** How far the ground is from plain, to be taken away from it or added: that shines through as much as nothing covers it (by blending). */
export const CHANGE = `#version 300 es
precision highp float;
uniform sampler2D u_ground;
uniform sampler2D u_there;
uniform sampler2D u_bare;
uniform bool u_houses;
uniform vec3 u_plain;
uniform float u_way;
out vec4 color;
void main() {
  float there = textureLod(u_there, gl_FragCoord.xy / vec2(textureSize(u_ground, 0)), 0.0).a;
  if (there <= 0.0) discard;
  vec4 ground = texelFetch(u_ground, ivec2(gl_FragCoord.xy), 0);
  // A house, or a street's name beneath one: not the living ground.
  bool house = u_houses && ground.rgb != texelFetch(u_bare, ivec2(gl_FragCoord.xy), 0).rgb;
  color = house ? vec4(0.0) : vec4(max(vec3(0.0), (u_plain * ground.a - ground.rgb) * u_way) * there, 0.0);
}`;
/** The map's own alpha again. */
export const AGAIN = `#version 300 es
precision highp float;
uniform sampler2D u_ground;
out vec4 color;
void main() { color = texelFetch(u_ground, ivec2(gl_FragCoord.xy), 0); }`;

export class PlainUnder {
  private map: MlMap | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private programs: { around: Program; change: Program; again: Program } | null = null;
  /** The map without radar. */
  private ground: Copy | null = null;
  /** And without buildings in 3D. */
  private bare: Copy | null = null;
  private houses = false;
  /** Buildings stand on the flat map, and the radar shows something in the picture. Copies for them are only made while it does. */
  private stand = false;
  private echoes = false;
  private query: WebGLQuery | null = null;
  /** Pictures were drawn since that weren't counted. */
  private missed = false;
  /** The radar at half the size and at a quarter, and what is around it. */
  private drawn: Copy | null = null;
  private less: Copy | null = null;
  private there: Copy | null = null;
  private on = true;
  private failed = false;
  /** The lower one has set the alpha: the upper one has to put it back. */
  private open = false;
  private parted = false;

  constructor(
    private plain: Rgb,
    /** Told when it can't be done (`false`): then the ground itself has to be plain. */
    private readonly told: (works: boolean) => void,
  ) {}

  private readonly below: CustomLayerInterface = {
    id: UNDER_ALL,
    type: "custom",
    prerender: (gl) => this.safely(() => this.prepare(gl as WebGL2RenderingContext)),
    render: (gl) => this.safely(() => this.begin(gl as WebGL2RenderingContext, gl.drawingBufferWidth, gl.drawingBufferHeight)),
    renderToTerrainTile: (gl, tile) => this.safely(() => this.begin(gl as WebGL2RenderingContext, tile.width, tile.height)),
    terrainTileRevision: 1,
  };
  private readonly above: CustomLayerInterface = {
    id: OVER_ALL,
    type: "custom",
    render: (gl) => this.safely(() => this.end(gl as WebGL2RenderingContext, gl.drawingBufferWidth, gl.drawingBufferHeight, false)),
    renderToTerrainTile: (gl, tile) => this.safely(() => this.end(gl as WebGL2RenderingContext, tile.width, tile.height, true)),
    terrainTileRevision: 1,
  };

  private readonly without: CustomLayerInterface = {
    id: UNDER_HOUSES,
    type: "custom",
    render: (gl) => this.safely(() => this.keep(gl as WebGL2RenderingContext, gl.drawingBufferWidth, gl.drawingBufferHeight)),
    // Nothing to keep on terrain. But without this MapLibre begins a new set of the ground's tiles here: the layers after it would find them empty, and rain would shine on the ground instead of covering it.
    renderToTerrainTile: () => {},
    terrainTileRevision: 1,
  };

  /** Right after the layer `from` and right after the layer `to`: whatever comes later before `to` lies between them. `ground`: the top of the living ground. */
  attach(map: MlMap, from: string, to: string, ground?: string) {
    this.map = map;
    map.on("webglcontextlost", this.forget);
    const after = (id: string) => {
      const order = map.getLayersOrder();
      return order[order.indexOf(id) + 1];
    };
    // The upper one first: without it the lower one does nothing.
    map.addLayer(this.above, after(to));
    map.addLayer(this.below, after(from));
    if (ground && map.getLayer(ground)) map.addLayer(this.without, after(ground));
  }

  detach(alive: boolean) {
    const { map, gl } = this;
    if (!map) return;
    map.off("webglcontextlost", this.forget);
    if (alive) {
      for (const id of [UNDER_ALL, OVER_ALL, UNDER_HOUSES]) if (map.getLayer(id)) map.removeLayer(id);
      if (gl) {
        for (const c of [this.ground, this.bare, this.drawn, this.less, this.there]) if (c) free(gl, c);
        if (this.query) gl.deleteQuery(this.query);
        if (this.programs) for (const p of Object.values(this.programs)) gl.deleteProgram(p.program);
      }
    }
    this.forget();
    this.map = this.gl = null;
  }

  setPlain(plain: Rgb) {
    this.plain = plain;
    this.changed();
  }

  /** Off while no radar is on the map: then it costs nothing. */
  turn(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    this.changed();
  }

  private revision = 1;
  private changed() {
    this.below.terrainTileRevision = this.above.terrainTileRevision = ++this.revision;
    this.map?.triggerRepaint();
  }

  private readonly forget = () => {
    this.query = null;
    this.echoes = false;
    this.programs = this.ground = this.bare = this.drawn = this.less = this.there = null;
    this.open = false;
  };

  private safely(draw: () => void) {
    if (this.failed) return;
    try {
      draw();
    } catch (e) {
      this.failed = true;
      console.error("The living map, under the radar:", e);
      this.told(false);
      this.map?.triggerRepaint();
    }
  }

  /** Everything that may fail is tried before the picture is changed. */
  private prepare(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.open = this.houses = this.stand = false;
    if (!this.programs) {
      // Half the size can't be taken of a picture with smoothed edges: MapLibre has none unless it's asked for.
      if (gl.getContextAttributes()?.antialias) throw new Error("The map's edges are smoothed");
      const programs = { around: compiled(gl, FULL, AROUND_IT), change: compiled(gl, CELLS, CHANGE), again: compiled(gl, FULL, AGAIN) };
      if (gl.isContextLost()) return;
      this.programs = programs;
    }
    const parted = this.apart();
    if (parted === this.parted) return;
    this.parted = parted;
    this.told(!parted);
    this.changed();
  }

  /** On terrain, something that stands up is drawn between the two: they'd no longer be in the same picture. */
  private apart(): boolean {
    const map = this.map!;
    const order = map.getLayersOrder();
    const [from, to] = [order.indexOf(UNDER_ALL), order.indexOf(OVER_ALL)];
    if (from < 0 || to < from) return true;
    return !!map.getTerrain() && order.slice(from, to).some((id) => !FLAT.has(map.getLayer(id)!.type) && map.getLayoutProperty(id, "visibility") !== "none");
  }

  /** Only where buildings stand up: a copy takes time. */
  private keep(gl: WebGL2RenderingContext, width: number, height: number) {
    const map = this.map;
    if (!this.on || !this.programs || this.parted || !map?.getLayer(BUILDINGS_3D_ID) || map.getZoom() < BUILDINGS_FROM || map.getTerrain()) return;
    this.stand = true;
    if (!this.echoes) return;
    this.bare = this.copied(gl, this.bare, width, height);
    this.houses = true;
  }

  /** Counts what is drawn meanwhile, if anybody needs to know: the answer comes a picture or two later, and nothing waits for it. */
  private counted(gl: WebGL2RenderingContext, draw: () => void) {
    if (this.stand && this.query) this.missed = true;
    const query = this.stand && !this.query ? gl.createQuery() : null;
    if (!query) return draw();
    this.query = query;
    this.missed = false;
    gl.beginQuery(gl.ANY_SAMPLES_PASSED, query);
    draw();
    gl.endQuery(gl.ANY_SAMPLES_PASSED);
    const look = () => {
      if (this.query !== query) return;
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return void requestAnimationFrame(look);
      const some = !!gl.getQueryParameter(query, gl.QUERY_RESULT);
      gl.deleteQuery(query);
      this.query = null;
      // The first echo: once more, now with the copy. And the last picture of a movement has to have been counted.
      if (some ? !this.echoes : this.missed) this.map?.triggerRepaint();
      this.echoes = some;
    };
    requestAnimationFrame(look);
  }

  private copied(gl: WebGL2RenderingContext, old: Copy | null, width: number, height: number): Copy {
    const copy = sized(gl, old, width, height, false);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, copy.texture);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, width, height);
    return copy;
  }

  private begin(gl: WebGL2RenderingContext, width: number, height: number) {
    if (!this.on || !this.programs || this.parted || !this.map?.getLayer(OVER_ALL)) return;
    this.ground = this.copied(gl, this.ground, width, height);
    gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(false, false, false, true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.colorMask(true, true, true, true);
    this.open = true;
  }

  private end(gl: WebGL2RenderingContext, width: number, height: number, tile: boolean) {
    if (!this.open || !this.programs || !this.ground) return;
    this.open = false;
    const { around, change, again } = this.programs;
    const target = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    for (const test of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.BLEND]) gl.disable(test);
    gl.colorMask(true, true, true, true);
    gl.bindVertexArray(null);
    // Each pixel of the smaller ones is the average of four, so no echo falls between them. Two steps where a point is two pixels wide or more.
    const ratio = this.map!.getPixelRatio();
    const half = (n: number) => Math.ceil(n / 2);
    let from = (this.drawn = sized(gl, this.drawn, half(width), half(height), true));
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, from.frame);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, from.width, from.height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    if (ratio >= 1.5) {
      this.less = sized(gl, this.less, half(from.width), half(from.height), true);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.frame);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.less.frame);
      gl.blitFramebuffer(0, 0, from.width, from.height, 0, 0, this.less.width, this.less.height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      from = this.less;
    }

    const there = (this.there = sized(gl, this.there, from.width, from.height, true));
    gl.bindFramebuffer(gl.FRAMEBUFFER, there.frame);
    gl.viewport(0, 0, there.width, there.height);
    gl.useProgram(around.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, from.texture);
    gl.uniform1i(around.loc("u_drawn"), 0);
    gl.uniform2f(around.loc("u_rim"), (RIM * ratio) / width, (RIM * ratio) / height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, there.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
    gl.generateMipmap(gl.TEXTURE_2D);

    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, width, height);
    gl.useProgram(change.program);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.ground.texture);
    gl.uniform1i(change.loc("u_there"), 0);
    gl.uniform1i(change.loc("u_ground"), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, (this.houses ? this.bare! : this.ground).texture);
    gl.uniform1i(change.loc("u_bare"), 2);
    gl.uniform1i(change.loc("u_houses"), this.houses ? 1 : 0);
    gl.uniform3f(change.loc("u_plain"), ...this.plain);
    // About as large as half a cell.
    gl.uniform1f(change.loc("u_level"), Math.max(0, Math.floor(Math.log2(Math.min(there.width / ACROSS, there.height / DOWN) / 2))));
    // A dark map's plain land is darker than anything on it, a light one's is lighter: one way is enough.
    const darker = this.plain[0] < 0.5;
    gl.uniform1f(change.loc("u_way"), darker ? -1 : 1);
    gl.enable(gl.BLEND);
    gl.blendEquationSeparate(darker ? gl.FUNC_REVERSE_SUBTRACT : gl.FUNC_ADD, gl.FUNC_ADD);
    gl.blendFuncSeparate(gl.ONE_MINUS_DST_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
    // Without the copy nobody can tell houses from ground yet: that one picture stays as it is.
    if (this.stand && !this.houses) gl.colorMask(false, false, false, false);
    this.counted(gl, () => gl.drawArrays(gl.TRIANGLES, 0, ACROSS * DOWN * 6));
    gl.blendEquation(gl.FUNC_ADD);
    gl.disable(gl.BLEND);

    gl.colorMask(false, false, false, true);
    if (tile || this.map!.getPitch() > 0) {
      // A tile of the ground, and what lies behind a tilted map, may be see-through.
      gl.useProgram(again.program);
      gl.uniform1i(again.loc("u_ground"), 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    } else {
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.colorMask(true, true, true, true);
    gl.activeTexture(gl.TEXTURE0);
  }
}
