/** What both parts of the living map (./ground-layer, ./plain-under) need of the graphics card. */

/** One triangle over all of the picture. */
export const FULL = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0), 0.0, 1.0);
}`;

export interface Program {
  program: WebGLProgram;
  loc: (name: string) => WebGLUniformLocation | null;
}

export interface Copy {
  texture: WebGLTexture;
  frame: WebGLFramebuffer | null;
  width: number;
  height: number;
}

export function compiled(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(program) ?? "The shader doesn't link");
  const known = new Map<string, WebGLUniformLocation | null>();
  const loc = (name: string) => {
    if (!known.has(name)) known.set(name, gl.getUniformLocation(program, name));
    return known.get(name)!;
  };
  return { program, loc };
}

/** A picture of that size: the one there is, or a new one. */
export function sized(gl: WebGL2RenderingContext, old: Copy | null, width: number, height: number, drawInto: boolean): Copy {
  if (old?.width === width && old.height === height) return old;
  if (old) free(gl, old);
  const target = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
  const to: Copy = { texture: gl.createTexture()!, frame: null, width, height };
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, to.texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
  for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
  if (drawInto) {
    to.frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to.texture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  }
  return to;
}
export function free(gl: WebGL2RenderingContext, { texture, frame }: Copy) {
  gl.deleteTexture(texture);
  gl.deleteFramebuffer(frame);
}
