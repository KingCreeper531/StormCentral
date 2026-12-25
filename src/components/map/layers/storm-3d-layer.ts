import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from "maplibre-gl";
import { frameBudget, type FrameLevel } from "@/lib/map/frame-budget";
import { COARSE, coarseSize, mercator, TOP_DBZ, type StormOverMap } from "@/lib/pro/volume-over-map";

/** How fine the storm is drawn at each level of the map's shared drawing time (lib/map/frame-budget): of the picture's own width and height, and cells to a step. */
const FINE: Record<FrameLevel, { scale: number; step: number }> = { full: { scale: 0.5, step: 0.9 }, less: { scale: 0.4, step: 1.2 }, least: { scale: 0.28, step: 1.8 } };
/** Weak echo is a haze one sees through, strong is thick: from and to these dBZ, so much of the light is held back per kilometer. */
const THICK = { from: 18, to: 55, least: 0.035, most: 1.5 };

/** Somebody who goes this near (meters) to look at streets isn't to stand in a wall of rain: echo between the eye and the place looked at is left clear. */
const CLOSE_M = 15_000;

export const UNDER_NAMES = "storm-3d-under-names";

/** Up to here the storm is a haze: names are read through it. */
const HAZE_ALPHA = 0.08;

const CORNERS = `#version 300 es
out vec2 v_at;
void main() { v_at = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(v_at, 0.0, 1.0); }`;

/** Follows each pixel's line of sight through the storm and adds up what's there: its color, and how far off it is. */
const MARCH = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 v_at;
uniform sampler3D cells; uniform sampler3D coarse; uniform sampler2D palette;
uniform vec3 eye; uniform vec3 mid; uniform vec3 right; uniform vec3 up;
uniform vec3 low; uniform vec3 high; uniform float ground; uniform vec3 blocks;
uniform vec4 deep; uniform vec4 deepW; uniform float step_m; uniform float filled; uniform float middle; uniform vec3 haze;
layout(location = 0) out vec4 color; layout(location = 1) out vec4 depth;
vec3 pack(float d) { vec3 p = fract(d * vec3(1.0, 255.0, 65025.0)); return p - vec3(p.yz / 255.0, 0.0); }
void main() {
  vec3 way = normalize(mid + right * v_at.x + up * v_at.y);
  vec3 a = (vec3(low.xy, max(low.z, ground)) - eye) / way, b = (high - eye) / way;
  vec3 near = min(a, b), far = max(a, b);
  float t = max(max(near.x, near.y), max(near.z, 0.0)), end = min(far.x, min(far.y, far.z));
  color = vec4(0.0); depth = vec4(1.0);
  if (t >= end) return;
  vec3 whole = high - low;
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  t += step_m * grain;
  float seen = 1.0, first = -1.0;
  for (int i = 0; i < 420 && t < end; i++) {
    vec3 p = (eye + way * t - low) / whole;
    if (texture(coarse, p).r < 0.5) {
      // Nothing in this block nor right beside it: on to where the line leaves it.
      vec3 at = p * blocks; vec3 side = (floor(at) + step(0.0, way) - at) / blocks * whole / way;
      t += max(step_m * 0.5, min(side.x, min(side.y, side.z)) + step_m * 0.05);
      continue;
    }
    vec4 c = texture(cells, p);
    float part = c.g * mix(c.a, 1.0, filled);
    if (part > 0.004) {
      float dbz = c.r / max(c.g, 0.004);
      float s = clamp((dbz * ${TOP_DBZ.toFixed(1)} - ${THICK.from.toFixed(1)}) / ${(THICK.to - THICK.from).toFixed(1)}, 0.0, 1.0);
      float held = 1.0 - exp(-mix(${THICK.least}, ${THICK.most.toFixed(1)}, s * s * s) * smoothstep(0.0, 0.9, part) * smoothstep(0.7, 1.1, t / min(middle, ${CLOSE_M.toFixed(1)})) * step_m * 0.001);
      vec3 lit = texture(palette, vec2(dbz, 0.5)).rgb * mix(0.5, 1.12, c.b);
      lit = mix(lit, haze, 0.24 * smoothstep(0.9, 2.2, t / middle));
      color.rgb += min(lit, 1.0) * held * seen;
      seen *= 1.0 - held;
      if (first < 0.0 && seen < 0.6) first = t;
      if (seen < 0.02) break;
    }
    t += step_m;
  }
  if (seen < 0.02) { color.rgb /= 1.0 - seen; seen = 0.0; }
  color.a = 1.0 - seen;
  vec4 at = vec4(eye + way * (first < 0.0 ? min(t, end) : first), 1.0);
  depth = vec4(pack(clamp(dot(deep, at) / dot(deepW, at) * 0.5 + 0.5, 0.0, 0.99999)), first < 0.0 ? 0.0 : 1.0);
}`;

/** Lays that over the map. "solid": only its distance, where it's thick, for what is drawn after it. */
const LAY = `#version 300 es
precision highp float;
in vec2 v_at; uniform sampler2D color; uniform highp sampler2D depth; uniform sampler2D bare; uniform vec2 room; uniform float solid; uniform float named; out vec4 fragColor;
void main() {
  vec2 p = v_at * 0.5 + 0.5; vec4 c = texture(color, p);
  if (c.a < 0.004) discard;
  vec4 d = texture(depth, p);
  if (solid > 0.5 && d.a < 0.5) discard;
  gl_FragDepth = mix(room.x, room.y, dot(d.rgb, vec3(1.0, 1.0 / 255.0, 1.0 / 65025.0)));
  // A name behind it is gone, not half there: where it's more than a haze, what was there before the names shows through.
  float gone = named * smoothstep(${HAZE_ALPHA}, ${HAZE_ALPHA + 0.2}, c.a);
  fragColor = vec4(c.rgb + (1.0 - c.a) * gone * texture(bare, p).rgb, c.a + (1.0 - c.a) * gone);
}`;

/** The far ground fades into the air, up to the line where the sky begins: the map's own ground ends short of it. */
const AIR = `#version 300 es
precision highp float;
in vec2 v_at; uniform float line; uniform float whole; uniform vec3 air; out vec4 fragColor;
void main() {
  float down = (line - v_at.y) * 0.5;
  if (down < 0.0 && whole < 0.5) discard;
  float a = whole > 0.5 ? 1.0 : 1.0 - smoothstep(0.05, 0.26, down);
  fragColor = vec4(air * a, a);
}`;

const NAMES = ["cells", "coarse", "palette", "eye", "mid", "right", "up", "low", "high", "ground", "blocks", "deep", "deepW", "step_m", "filled", "middle", "haze", "color", "depth", "room", "solid", "bare", "named", "line", "whole", "air"] as const;
interface Program {
  program: WebGLProgram;
  at: Record<(typeof NAMES)[number], WebGLUniformLocation | null>;
}

function build(gl: WebGL2RenderingContext, fragment: string): Program {
  const program = gl.createProgram()!;
  for (const [kind, source] of [[gl.VERTEX_SHADER, CORNERS], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "The storm's shader didn't link");
  return { program, at: Object.fromEntries(NAMES.map((n) => [n, gl.getUniformLocation(program, n)])) as Program["at"] };
}

type Mat = readonly number[];
/** The inverse of a 4 by 4 matrix, column by column. */
function inverse(m: Mat): number[] {
  const a = Array.from({ length: 4 }, (_, r) => [...[0, 1, 2, 3].map((c) => m[4 * c + r]!), ...[0, 1, 2, 3].map((c) => +(c === r))]);
  for (let i = 0; i < 4; i++) {
    const best = [0, 1, 2, 3].slice(i).reduce((x, y) => (Math.abs(a[y]![i]!) > Math.abs(a[x]![i]!) ? y : x));
    [a[i], a[best]] = [a[best]!, a[i]!];
    const by = a[i]![i]!;
    a[i] = a[i]!.map((v) => v / by);
    for (let r = 0; r < 4; r++) {
      const k = a[r]![i]!;
      if (r !== i) a[r] = a[r]!.map((v, c) => v - k * a[i]![c]!);
    }
  }
  return Array.from({ length: 16 }, (_, k) => a[k % 4]![4 + (k >> 2)]!);
}
const times = (m: Mat, [x, y, z, w]: readonly [number, number, number, number]) => [0, 1, 2, 3].map((r) => m[r]! * x + m[4 + r]! * y + m[8 + r]! * z + m[12 + r]! * w) as [number, number, number, number];
const point = (m: Mat, x: number, y: number, z: number, w = 1) => ((p) => [p[0] / p[3], p[1] / p[3], p[2] / p[3]] as const)(times(m, [x, y, z, w]));

/** A storm's radar volume in the map's own space, see-through like rain is: buildings hide what's behind them, and where it's thick it hides them. */
export class Storm3dLayer implements CustomLayerInterface {
  readonly id: string;
  readonly type = "custom" as const;
  readonly renderingMode = "3d" as const;
  private map: MlMap | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private march: Program | null = null;
  private lay: Program | null = null;
  private sky: Program | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private textures: WebGLTexture[] = [];
  private target: { frame: WebGLFramebuffer; color: WebGLTexture; depth: WebGLTexture; wide: number; tall: number } | null = null;
  /** The map as it was before its names were drawn. */
  private bare: { texture: WebGLTexture; wide: number; tall: number } | null = null;
  private fine = FINE.full;
  private leave = () => {};
  private filled = true;
  private shown = true;
  /** What the picture that's there was made for. */
  private made = "";

  constructor(
    private readonly storm: StormOverMap,
    /** The ground's height over the sea under the storm. */
    private groundM: number,
    /** The air's color far away, 0 to 1. */
    private readonly air: readonly [number, number, number] = [0.05, 0.07, 0.11],
    id = "storm-3d",
  ) {
    this.id = id;
  }

  setGround(m: number) {
    this.groundM = m;
    this.map?.triggerRepaint();
  }

  /** Put away while the flat radar stands in for it: two times in one picture would be told apart by nobody. */
  setShown(on: boolean) {
    this.shown = on;
    this.map?.triggerRepaint();
  }

  /** Whether what's worked out between the beams is drawn as well. */
  setFilled(on: boolean) {
    this.filled = on;
    this.map?.triggerRepaint();
  }

  onAdd(map: MlMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext;
    this.map = map;
    this.gl = gl;
    this.march = build(gl, MARCH);
    this.lay = build(gl, LAY);
    this.sky = build(gl, AIR);
    this.vao = gl.createVertexArray();
    this.leave = frameBudget(map).join("storm", (level) => {
      this.fine = FINE[level];
      map.triggerRepaint();
    });
  }

  /** Only from `prerender`: after that the map sets the graphics chip up anew for itself, and after `onAdd` it doesn't. */
  private load(gl: WebGL2RenderingContext) {
    const { size, cells, coarse, palette } = this.storm;
    // The map's own code sets these for its pictures: a storm's rows come as they are.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const block = (inside: number, format: number, [x, y, z]: readonly [number, number, number], data: Uint8Array, filter: number) => {
      const texture = gl.createTexture()!;
      this.textures.push(texture);
      gl.bindTexture(gl.TEXTURE_3D, texture);
      gl.texImage3D(gl.TEXTURE_3D, 0, inside, x, y, z, 0, format, gl.UNSIGNED_BYTE, data);
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, wrap, gl.CLAMP_TO_EDGE);
      for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, f, filter);
    };
    block(gl.RGBA8, gl.RGBA, size, cells, gl.LINEAR);
    block(gl.R8, gl.RED, coarseSize(size), coarse, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_3D, null);
    this.textures.push(this.flat(gl, 256, 1, gl.LINEAR, palette));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }

  private flat(gl: WebGL2RenderingContext, wide: number, tall: number, filter: number, data: Uint8Array | null = null) {
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, wide, tall, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, filter);
    return texture;
  }

  /** From the storm's meters (east, south, up from the ground) to the screen. */
  private matrix({ defaultProjectionData }: CustomRenderMethodInput): number[] {
    const o = mercator(this.storm.origin);
    // Worked out in 64 bits before it goes to the graphics chip: at street level its 32 aren't enough for a place on earth.
    const m = Array.from(defaultProjectionData.mainMatrix as unknown as ArrayLike<number>);
    const out = m.map((v) => v * o.perM);
    for (let r = 0; r < 4; r++) out[12 + r] = m[r]! * o.x + m[4 + r]! * o.y + m[12 + r]!;
    return out;
  }

  /** The storm's own picture, smaller than the map's; made anew only when something about it has changed. */
  prerender(context: WebGLRenderingContext | WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const gl = context as WebGL2RenderingContext;
    const { map, march, storm } = this;
    if (!map || !march || !this.shown) return;
    const { scale, step } = this.fine;
    const [wide, tall] = [Math.max(1, Math.round(gl.drawingBufferWidth * scale)), Math.max(1, Math.round(gl.drawingBufferHeight * scale))];
    const m = this.matrix(input);
    const made = [wide, tall, step, this.filled, this.groundM, ...m].join();
    if (made === this.made && this.target) return;
    this.made = made;
    if (!this.textures.length) this.load(gl);
    if (this.target?.wide !== wide || this.target.tall !== tall) {
      this.drop(gl);
      const [color, depth, frame] = [this.flat(gl, wide, tall, gl.LINEAR), this.flat(gl, wide, tall, gl.NEAREST), gl.createFramebuffer()!];
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, depth, 0);
      this.target = { frame, color, depth, wide, tall };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target!.frame);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.viewport(0, 0, wide, tall);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.colorMask(true, true, true, true);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    gl.clearBufferfv(gl.COLOR, 1, [1, 1, 1, 0]);
    const back = inverse(m);
    const eye = point(back, 0, 0, 1, 0);
    // Lines of sight: to the middle of the picture, and how they change to its right and upper edge.
    const [mid, right, up] = [point(back, 0, 0, 1), point(back, 1, 0, 1), point(back, 0, 1, 1)];
    const long = Math.hypot(...mid.map((v, i) => v - eye[i]!)) || 1;
    const { size, stepM, upM, bottomM } = storm;
    const wideM = (size[0] * stepM) / 2;
    const floor = bottomM - upM / 2 - this.groundM;
    const { at } = march;
    gl.useProgram(march.program);
    this.textures.forEach((texture, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(i < 2 ? gl.TEXTURE_3D : gl.TEXTURE_2D, texture);
    });
    [at.cells, at.coarse, at.palette].forEach((u, i) => gl.uniform1i(u, i));
    gl.uniform3f(at.eye, ...eye);
    gl.uniform3f(at.mid, ...(mid.map((v, i) => (v - eye[i]!) / long) as [number, number, number]));
    gl.uniform3f(at.right, ...(right.map((v, i) => (v - mid[i]!) / long) as [number, number, number]));
    gl.uniform3f(at.up, ...(up.map((v, i) => (v - mid[i]!) / long) as [number, number, number]));
    gl.uniform3f(at.low, -wideM, -wideM, floor);
    gl.uniform3f(at.high, wideM, wideM, floor + size[2] * upM);
    gl.uniform1f(at.ground, 0);
    gl.uniform3f(at.blocks, size[0] / COARSE, size[1] / COARSE, size[2] / COARSE);
    gl.uniform4f(at.deep, m[2]!, m[6]!, m[10]!, m[14]!);
    gl.uniform4f(at.deepW, m[3]!, m[7]!, m[11]!, m[15]!);
    gl.uniform1f(at.step_m, step * stepM);
    gl.uniform1f(at.filled, this.filled ? 1 : 0);
    // How far off the map's middle is, in meters.
    gl.uniform1f(at.middle, map.getCanvas().clientHeight / (2 * Math.tan(input.fov / 2)) / (mercator(storm.origin).perM * 512 * 2 ** map.getZoom()));
    gl.uniform3f(at.haze, ...this.air);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    this.textures.forEach((_, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(i < 2 ? gl.TEXTURE_3D : gl.TEXTURE_2D, null);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Goes right under the map's names (`before`): puts the air over the far ground, and keeps the picture for `render`. */
  readonly under: CustomLayerInterface = {
    id: UNDER_NAMES,
    type: "custom",
    renderingMode: "2d",
    render: (context, input) => this.beforeNames(context as WebGL2RenderingContext, input),
  };

  private beforeNames(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    const { sky } = this;
    if (!sky || !this.shown) return;
    const m = this.matrix(input);
    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    // First what the map has left open: its sky can end a little over the ground's end.
    gl.useProgram(sky.program);
    gl.disable(gl.DEPTH_TEST);
    gl.uniform3f(sky.at.air, ...this.air);
    gl.uniform1f(sky.at.whole, 1);
    gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.uniform1f(sky.at.whole, 0);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // Where the flat ground would end, however far it went: straight ahead.
    const [x, y] = [m[3]!, m[7]!];
    const far = m[3]! * x + m[7]! * y;
    if (far > 0) {
      gl.uniform1f(sky.at.line, (m[1]! * x + m[5]! * y) / far);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindVertexArray(null);
    const [wide, tall] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    gl.activeTexture(gl.TEXTURE0);
    if (this.bare?.wide !== wide || this.bare.tall !== tall) {
      if (this.bare) gl.deleteTexture(this.bare.texture);
      this.bare = { texture: this.flat(gl, wide, tall, gl.NEAREST), wide, tall };
    }
    gl.bindTexture(gl.TEXTURE_2D, this.bare.texture);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, wide, tall);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  /** Whether the storm is more than a haze anywhere in a box on the map (its pixels, from the upper left corner). For a map at rest: it asks the graphics chip. */
  hides(): ((box: readonly [left: number, top: number, right: number, bottom: number]) => boolean) | null {
    const { target, map, gl } = this;
    if (!target || !map || !gl || !this.shown) return null;
    const { wide, tall } = target;
    const seen = new Uint8Array(4 * wide * tall);
    const before = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.frame);
    gl.readPixels(0, 0, wide, tall, gl.RGBA, gl.UNSIGNED_BYTE, seen);
    gl.bindFramebuffer(gl.FRAMEBUFFER, before);
    const { clientWidth, clientHeight } = map.getCanvas();
    const [kx, ky] = [wide / clientWidth, tall / clientHeight];
    return ([left, top, right, bottom]) => {
      for (let y = Math.max(0, Math.floor(tall - bottom * ky)); y < Math.min(tall, tall - top * ky); y++)
        for (let x = Math.max(0, Math.floor(left * kx)); x < Math.min(wide, right * kx); x++) if (seen[4 * (y * wide + x) + 3]! > HAZE_ALPHA * 255) return true;
      return false;
    };
  }

  render(context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext;
    const { lay, target, bare } = this;
    if (!lay || !target || !this.shown) return;
    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(lay.program);
    [target.color, target.depth, bare?.texture ?? target.color].forEach((texture, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    });
    gl.uniform1i(lay.at.color, 0);
    gl.uniform1i(lay.at.depth, 1);
    gl.uniform1i(lay.at.bare, 2);
    gl.uniform1f(lay.at.named, bare ? 1 : 0);
    gl.uniform2fv(lay.at.room, gl.getParameter(gl.DEPTH_RANGE) as Float32Array);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.uniform1f(lay.at.solid, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.colorMask(false, false, false, false);
    gl.uniform1f(lay.at.solid, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.colorMask(true, true, true, true);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  private drop(gl: WebGL2RenderingContext) {
    if (!this.target) return;
    gl.deleteFramebuffer(this.target.frame);
    gl.deleteTexture(this.target.color);
    gl.deleteTexture(this.target.depth);
    this.target = null;
  }

  onRemove(_map: MlMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext;
    this.leave();
    this.drop(gl);
    this.textures.forEach((t) => gl.deleteTexture(t));
    if (this.bare) gl.deleteTexture(this.bare.texture);
    this.bare = null;
    gl.deleteVertexArray(this.vao);
    for (const p of [this.march, this.lay, this.sky]) if (p) gl.deleteProgram(p.program);
    this.textures = [];
    this.vao = this.march = this.lay = this.sky = this.map = this.gl = null;
  }
}
