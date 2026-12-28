import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from "maplibre-gl";
import { frameBudget, type FrameLevel } from "@/lib/map/frame-budget";
import { COARSE, coarseSize, mercator, TOP_DBZ, type StormOverMap } from "@/lib/pro/volume-over-map";

/** How fine the storm is drawn at each level of the map's shared drawing time (lib/map/frame-budget): of the picture's own width and height, and cells to a step. */
const FINE: Record<FrameLevel, { scale: number; step: number }> = { full: { scale: 0.5, step: 0.9 }, less: { scale: 0.4, step: 1.2 }, least: { scale: 0.28, step: 1.8 } };
/**
 * So much of the light is held back per kilometer. Rain up to the first two is a shell one sees through, more of it the
 * stronger it is; the core past the last two is solid: its shape is what's seen, through the shell.
 */
const THICK = { from: 20, to: 50, least: 0.012, most: 0.11, core: { from: 49.5, to: 53.5, by: 5 } };
/** How dark the side away from the light gets, how bright the one that faces it, and how much of the light's own white lies on the brightest: pure red can't get any brighter, and its shape would be gone there. */
const SHADE = { from: 0.2, to: 0.88, bright: 1.05, white: 0.3 };
/** On a light map the shell holds back so much more: thin colors that glow over a dark ground are nearly gone on a white one, and a hurricane far from its radar has no solid core. */
const ON_LIGHT = 2;
/** How dark that gets: the core on a light and on a dark map (where it would be lost), and the shell, which would look like smoke. */
const DARKEST = { light: 0.24, dark: 0.34, shell: 0.55 };
/** The heaviest rain and hail (from and to these dBZ) shine by themselves, so that the core shows through what's around it. */
const GLOW = { from: 50, to: 64, by: 0.3 };
/** Between these zooms somebody is down in the streets: what's left of the storm there is a veil behind the houses, and no wall. */
const VEIL = { from: 12.3, to: 14.2, left: 0.72 };

/** Somebody who goes this near (meters) to look at streets isn't to stand in a wall of rain: echo between the eye and the place looked at is left clear. */
const CLOSE_M = 15_000;

export const UNDER_NAMES = "storm-3d-under-names";
export const ON_GROUND = "storm-3d-ground";
/** It goes and comes back this softly when somebody comes too near. */
const FADE_MS = 300;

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
uniform vec4 deep; uniform vec4 deepW; uniform float step_m; uniform float filled; uniform float middle; uniform vec3 haze; uniform float darkest; uniform float shell;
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
      float dbzs = dbz * ${TOP_DBZ.toFixed(1)};
      float s = clamp((dbz * ${TOP_DBZ.toFixed(1)} - ${THICK.from.toFixed(1)}) / ${(THICK.to - THICK.from).toFixed(1)}, 0.0, 1.0);
      float held = 1.0 - exp(-(shell * mix(${THICK.least}, ${THICK.most}, s * s) + ${THICK.core.by.toFixed(1)} * smoothstep(${THICK.core.from.toFixed(1)}, ${THICK.core.to.toFixed(1)}, dbzs)) * smoothstep(0.0, 0.9, part) * smoothstep(0.7, 1.1, t / min(middle, ${CLOSE_M.toFixed(1)})) * step_m * 0.001);
      vec3 lit = texture(palette, vec2(dbz, 0.5)).rgb * mix(mix(${DARKEST.shell}, darkest, smoothstep(40.0, 52.0, dbzs)), ${SHADE.bright}, smoothstep(${SHADE.from}, ${SHADE.to}, c.b));
      lit += ${SHADE.white} * smoothstep(0.62, 1.0, c.b);
      lit += texture(palette, vec2(dbz, 0.5)).rgb * ${GLOW.by} * smoothstep(${GLOW.from.toFixed(1)}, ${GLOW.to.toFixed(1)}, dbzs) * (1.0 - c.b);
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
in vec2 v_at; uniform sampler2D color; uniform highp sampler2D depth; uniform sampler2D bare; uniform vec2 room; uniform float solid; uniform float named; uniform float veil; out vec4 fragColor;
void main() {
  vec2 p = v_at * 0.5 + 0.5; vec4 c = texture(color, p) * veil;
  if (c.a < 0.004) discard;
  vec4 d = texture(depth, p);
  if (solid > 0.5 && (d.a < 0.5 || veil < 0.9)) discard;
  gl_FragDepth = mix(room.x, room.y, dot(d.rgb, vec3(1.0, 1.0 / 255.0, 1.0 / 65025.0)));
  // A name behind it is gone, not half there: where it's more than a haze, what was there before the names shows through.
  float gone = named * smoothstep(${HAZE_ALPHA}, ${HAZE_ALPHA + 0.2}, c.a);
  fragColor = vec4(c.rgb + (1.0 - c.a) * gone * texture(bare, p).rgb, c.a + (1.0 - c.a) * gone);
}`;

/** On the ground under it: its shadow, and a line around where it stands. */
const GROUND = `#version 300 es
precision highp float;
in vec2 v_at; uniform sampler2D floor_at; uniform vec3 eye; uniform vec3 mid; uniform vec3 right; uniform vec3 up; uniform vec3 low; uniform vec3 high; uniform vec4 edge; uniform float shadow; uniform vec4 clear; out vec4 fragColor;
void main() {
  vec3 way = normalize(mid + right * v_at.x + up * v_at.y);
  if (way.z > -0.0005) discard;
  vec2 at = (eye.xy - way.xy * eye.z / way.z - low.xy) / (high.xy - low.xy);
  if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0) discard;
  vec4 g = texture(floor_at, at);
  float wide = max(fwidth(g.g), 0.0005);
  // Where the storm fades out towards its block's edge the line does too: the rain goes on there.
  float line = g.a * (1.0 - smoothstep(0.6, 1.8, abs(g.g - 0.35) / wide));
  // The ground's own color over the pale radar around it, then the shadow on that, then the line.
  float bare = clear.a * g.b, a = shadow * g.r;
  vec4 c = vec4(clear.rgb * bare, bare);
  c = vec4(c.rgb * (1.0 - a), a + c.a * (1.0 - a));
  fragColor = c * (1.0 - edge.a * line) + vec4(edge.rgb, 1.0) * edge.a * line;
}`;

/** The far ground fades into the air, up to the line where the sky begins, and the sky above it, in one: the map's own ends a little off that line. */
const AIR = `#version 300 es
precision highp float;
in vec2 v_at; uniform float line; uniform vec3 air; uniform vec3 high; out vec4 fragColor;
void main() {
  float down = (line - v_at.y) * 0.5;
  if (down < 0.0) fragColor = vec4(mix(air, high, smoothstep(0.0, 0.55, -down)), 1.0);
  else { float a = 1.0 - smoothstep(0.05, 0.26, down); fragColor = vec4(air * a, a); }
}`;

const NAMES = ["cells", "coarse", "palette", "eye", "mid", "right", "up", "low", "high", "ground", "blocks", "deep", "deepW", "step_m", "filled", "middle", "haze", "color", "depth", "room", "solid", "bare", "named", "line", "air", "veil", "floor_at", "edge", "shadow", "darkest", "shell", "clear"] as const;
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

type Spot = readonly [number, number, number];
/** From where and which way the picture is looked at, in the storm's meters; and its block. */
interface Sight {
  m: number[];
  eye: Spot;
  mid: Spot;
  right: Spot;
  up: Spot;
  low: Spot;
  high: Spot;
}
function aim(gl: WebGL2RenderingContext, at: Program["at"], s: Sight) {
  for (const k of ["eye", "mid", "right", "up", "low", "high"] as const) gl.uniform3f(at[k], ...s[k]);
}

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
  private floor: Program | null = null;
  private floorTexture: WebGLTexture | null = null;
  /** Lines of sight and the screen, as the picture that's there was made with. */
  private seen: Sight | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private textures: WebGLTexture[] = [];
  private target: { frame: WebGLFramebuffer; color: WebGLTexture; depth: WebGLTexture; wide: number; tall: number } | null = null;
  /** The map as it was before its names were drawn. */
  private bare: { texture: WebGLTexture; wide: number; tall: number } | null = null;
  private fine = FINE.full;
  private leave = () => {};
  private filled = true;
  private shown = true;
  /** Somebody is too near to see it: only its outline on the ground stays. So much of the rest is left, 1 to 0. */
  private near = false;
  private left = 1;
  private since = 0;
  /** What the picture that's there was made for. */
  private made = "";

  constructor(
    private readonly storm: StormOverMap,
    /** The ground's height over the sea under the storm. */
    private groundM: number,
    /** The air's color far away, 0 to 1. */
    private readonly air: readonly [number, number, number] = [0.05, 0.07, 0.11],
    /** And the sky's, high up. */
    private readonly high: readonly [number, number, number] = [0.02, 0.03, 0.05],
    private readonly dark = true,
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

  setNear(on: boolean) {
    if (on === this.near) return;
    this.near = on;
    this.since = performance.now();
    this.map?.triggerRepaint();
  }
  private fade() {
    const to = this.near ? 0 : 1;
    if (this.left === to) return;
    const now = performance.now();
    const by = (now - this.since) / FADE_MS;
    this.since = now;
    this.left = this.near ? Math.max(0, this.left - by) : Math.min(1, this.left + by);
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
    this.floor = build(gl, GROUND);
    this.vao = gl.createVertexArray();
    this.leave = frameBudget(map).join("storm", (level) => {
      this.fine = FINE[level];
      map.triggerRepaint();
    });
  }

  /** Only from `prerender`: after that the map sets the graphics chip up anew for itself, and after `onAdd` it doesn't. */
  private load(gl: WebGL2RenderingContext) {
    const { size, cells, coarse, palette, floor } = this.storm;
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
    this.floorTexture = this.flat(gl, 1, 1, gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, this.floorTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size[0], size[1], 0, gl.RGBA, gl.UNSIGNED_BYTE, floor);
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
    this.fade();
    if (!this.left) {
      // Its outline still has to lie right.
      this.sight(this.matrix(input));
      return;
    }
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
    const { size, stepM } = storm;
    const seen = this.sight(m);
    const { at } = march;
    gl.useProgram(march.program);
    this.textures.forEach((texture, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(i < 2 ? gl.TEXTURE_3D : gl.TEXTURE_2D, texture);
    });
    [at.cells, at.coarse, at.palette].forEach((u, i) => gl.uniform1i(u, i));
    aim(gl, at, seen);
    gl.uniform1f(at.ground, 0);
    gl.uniform3f(at.blocks, size[0] / COARSE, size[1] / COARSE, size[2] / COARSE);
    gl.uniform4f(at.deep, m[2]!, m[6]!, m[10]!, m[14]!);
    gl.uniform4f(at.deepW, m[3]!, m[7]!, m[11]!, m[15]!);
    gl.uniform1f(at.step_m, step * stepM);
    gl.uniform1f(at.filled, this.filled ? 1 : 0);
    // How far off the map's middle is, in meters.
    gl.uniform1f(at.middle, map.getCanvas().clientHeight / (2 * Math.tan(input.fov / 2)) / (mercator(storm.origin).perM * 512 * 2 ** map.getZoom()));
    gl.uniform3f(at.haze, ...this.air);
    gl.uniform1f(at.darkest, this.dark ? DARKEST.dark : DARKEST.light);
    gl.uniform1f(at.shell, this.dark ? 1 : ON_LIGHT);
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

  private sight(m: number[]): Sight {
    const back = inverse(m);
    const eye = point(back, 0, 0, 1, 0);
    // To the middle of the picture, and how that changes to its right and upper edge.
    const [mid, right, up] = [point(back, 0, 0, 1), point(back, 1, 0, 1), point(back, 0, 1, 1)];
    const long = Math.hypot(...mid.map((v, i) => v - eye[i]!)) || 1;
    const { size, stepM, upM, bottomM } = this.storm;
    const wideM = (size[0] * stepM) / 2;
    const foot = bottomM - upM / 2 - this.groundM;
    const part = (from: Spot, to: Spot): Spot => [(to[0] - from[0]) / long, (to[1] - from[1]) / long, (to[2] - from[2]) / long];
    return (this.seen = { m, eye, mid: part(eye, mid), right: part(mid, right), up: part(mid, up), low: [-wideM, -wideM, foot], high: [wideM, wideM, foot + size[2] * upM] });
  }

  /** Where a spot is on the map's picture, in its pixels: meters east and south of the storm's middle, and up from the ground. Null behind the eye, and before the first picture. */
  spot(east: number, south: number, up: number): { x: number; y: number } | null {
    const canvas = this.map?.getCanvas();
    if (!this.seen || !canvas) return null;
    const [x, y, , w] = times(this.seen.m, [east, south, up, 1]);
    return w > 0 ? { x: ((x / w + 1) / 2) * canvas.clientWidth, y: ((1 - y / w) / 2) * canvas.clientHeight } : null;
  }

  /** From where it's looked at, meters east and south of its middle and up; null before the first picture. */
  eye = (): Spot | null => this.seen?.eye ?? null;

  /** Goes on the ground, under streets and names: shadow and outline. */
  readonly onGround: CustomLayerInterface = {
    id: ON_GROUND,
    type: "custom",
    renderingMode: "2d",
    render: (context) => {
      const gl = context as WebGL2RenderingContext;
      const { floor, floorTexture, seen } = this;
      if (!floor || !floorTexture || !seen || !this.shown) return;
      gl.bindVertexArray(this.vao);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(floor.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, floorTexture);
      gl.uniform1i(floor.at.floor_at, 0);
      aim(gl, floor.at, seen);
      // A light line on a dark map, and the other way round; a shadow shows on both, on the dark one over the pale radar.
      gl.uniform4f(floor.at.edge, ...((this.dark ? [0.86, 0.9, 0.96, 0.7] : [0.12, 0.16, 0.24, 0.65]) as [number, number, number, number]));
      gl.uniform1f(floor.at.shadow, (this.dark ? 0.5 : 0.3) * this.left);
      gl.uniform4f(floor.at.clear, ...((this.dark ? [0.02, 0.03, 0.05, 0.75] : [0.97, 0.97, 0.96, 0.75]).map((v, i) => (i === 3 ? v * this.left : v)) as [number, number, number, number]));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindVertexArray(null);
    },
  };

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
    gl.useProgram(sky.program);
    gl.disable(gl.DEPTH_TEST);
    gl.uniform3f(sky.at.air, ...this.air);
    gl.uniform3f(sky.at.high, ...this.high);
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
    if (!target || !map || !gl || !this.shown || this.near) return null;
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
    if (!lay || !target || !this.shown || !this.left) return;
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
    const near = Math.max(0, Math.min(1, ((this.map?.getZoom() ?? 0) - VEIL.from) / (VEIL.to - VEIL.from)));
    gl.uniform1f(lay.at.veil, (1 - (1 - VEIL.left) * near) * this.left);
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
    gl.deleteTexture(this.floorTexture);
    this.floorTexture = this.bare = this.seen = null;
    gl.deleteVertexArray(this.vao);
    for (const p of [this.march, this.lay, this.sky, this.floor]) if (p) gl.deleteProgram(p.program);
    this.textures = [];
    this.vao = this.march = this.lay = this.sky = this.floor = this.map = this.gl = null;
  }
}
