import type { CustomLayerInterface, CustomRenderMethodInput, Map as MlMap } from "maplibre-gl";
import { mercator, type StormOverMap } from "@/lib/pro/volume-over-map";

const SLOW_MS = 45;
const LEAST_SHARE = 1 / 8;
/** Weaker echo is drawn as a thin haze, stronger as solid: from and to these dBZ. */
const HAZE = [20, 50] as const;

const VERTEX = `#version 300 es
in vec3 at; in float size; in float dbz; in vec3 color;
uniform mat4 matrix; uniform float lift; uniform float pixels; uniform float most;
out vec3 v_color; out float v_solid; out float v_light;
void main() {
  gl_Position = matrix * vec4(at.xy, at.z + lift, 1.0);
  gl_PointSize = clamp(size * pixels / gl_Position.w, 1.5, most);
  v_light = mix(0.88, 1.0, clamp(at.z / 11000.0, 0.0, 1.0));
  v_color = color; v_solid = clamp((dbz - ${HAZE[0].toFixed(1)}) / ${(HAZE[1] - HAZE[0]).toFixed(1)}, 0.0, 1.0);
}`;
/** Each gate is a flat spot as tall as the beam, brighter higher up, and not a ball: it isn't a thing in the air. Haze leaves pixels out by a fixed pattern: that needs no sorting, and what's behind shows through. */
const FRAGMENT = `#version 300 es
precision mediump float;
in vec3 v_color; in float v_solid; in float v_light; out vec4 fragColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0; float r = dot(p, p); if (r > 1.0) discard;
  highp float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (grain > mix(0.05, 1.0, v_solid * v_solid)) discard;
  float light = v_light * (0.95 + 0.05 * -p.y);
  fragColor = vec4(v_color * light, 1.0);
}`;

/** A storm's radar volume in the map's own space: buildings hide what's behind them, and it hides them. */
export class Storm3dLayer implements CustomLayerInterface {
  readonly id: string;
  readonly type = "custom" as const;
  readonly renderingMode = "3d" as const;
  private map: MlMap | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private buffers: WebGLBuffer[] = [];
  private most = 64;
  /** How much of the storm is drawn: less where the map couldn't be moved smoothly. */
  private share = 1;
  private gaps: number[] = [];
  private last = 0;

  constructor(
    private readonly storm: StormOverMap,
    /** The ground's height over the sea there, for a map without terrain. */
    private readonly groundM: number,
    id = "storm-3d",
  ) {
    this.id = id;
  }

  onAdd(map: MlMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext;
    this.map = map;
    const program = gl.createProgram()!;
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "The storm's shader didn't link");
    this.program = program;
    this.most = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1]!;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const { positions, sizes, values, colors } = this.storm;
    for (const [name, data, n, type] of [["at", positions, 3, gl.FLOAT], ["size", sizes, 1, gl.FLOAT], ["dbz", values, 1, gl.FLOAT], ["color", colors, 3, gl.UNSIGNED_BYTE]] as const) {
      const buffer = gl.createBuffer()!;
      this.buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      const place = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(place);
      gl.vertexAttribPointer(place, n, type, type === gl.UNSIGNED_BYTE, 0, 0);
    }
    gl.bindVertexArray(null);
  }

  render(context: WebGLRenderingContext | WebGL2RenderingContext, { defaultProjectionData, fov }: CustomRenderMethodInput) {
    const gl = context as WebGL2RenderingContext;
    const { map, program, storm } = this;
    if (!map || !program || !storm.count) return;
    const o = mercator(storm.origin);
    // Worked out in 64 bits before it goes to the graphics chip: at street level its 32 aren't enough for a place on earth.
    const m = Array.from(defaultProjectionData.mainMatrix as unknown as ArrayLike<number>);
    const matrix = new Float32Array(16);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) matrix[4 * c + r] = m[4 * c + r]! * o.perM;
      matrix[12 + r] = m[r]! * o.x + m[4 + r]! * o.y + m[12 + r]!;
    }
    const tall = gl.drawingBufferHeight;
    // The matrix gives the distance in the map's pixels; a meter there is so many of them, seen through this lens.
    const perMeter = o.perM * 512 * 2 ** map.getZoom();
    gl.useProgram(program);
    gl.uniformMatrix4fv(gl.getUniformLocation(program, "matrix"), false, matrix);
    // In 3D the map's ground can be drawn higher than it is. The storm stands on it at its own height, not stretched.
    const drawn = map.queryTerrainElevation({ lng: storm.origin.lon, lat: storm.origin.lat }) ?? 0;
    const real = map.getTerrain() ? drawn / (map.getTerrain()!.exaggeration ?? 1) : this.groundM;
    gl.uniform1f(gl.getUniformLocation(program, "lift"), drawn - real);
    gl.uniform1f(gl.getUniformLocation(program, "pixels"), (perMeter * tall) / (2 * Math.tan(fov / 2)));
    gl.uniform1f(gl.getUniformLocation(program, "most"), this.most);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.vao);
    this.keepUp(map);
    gl.drawArrays(gl.POINTS, 0, Math.ceil(storm.count * this.share));
    gl.bindVertexArray(null);
  }

  /** While the map moves: with most frames later than this, half of the points go. They're shuffled, so it's still the whole storm. */
  private keepUp(map: MlMap) {
    const now = performance.now();
    if (map.isMoving() && now - this.last < 1000) this.gaps.push(now - this.last);
    this.last = now;
    if (this.gaps.length < 12) return;
    if (this.gaps.sort((a, b) => a - b)[6]! > SLOW_MS && this.share > LEAST_SHARE) this.share /= 2;
    this.gaps = [];
  }

  onRemove(_map: MlMap, context: WebGLRenderingContext | WebGL2RenderingContext) {
    const gl = context as WebGL2RenderingContext;
    this.buffers.forEach((b) => gl.deleteBuffer(b));
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
    this.buffers = [];
    this.vao = this.program = this.map = null;
  }
}
