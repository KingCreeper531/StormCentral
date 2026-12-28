/** The points of a vector tile's shapes, for the build: the app draws them as they are. */
export type Point = [x: number, y: number];

/** The lines of a shape, or the rings of an area without the point that closes them. */
export function linesOf(shape: Uint8Array): Point[][] {
  const out: Point[][] = [];
  let [i, x, y] = [0, 0, 0];
  const int = () => {
    for (let [v, k] = [0, 1]; ; k *= 128) {
      const b = shape[i++]!;
      v += (b & 127) * k;
      if (b < 128) return v;
    }
  };
  const step = () => {
    const n = int();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };
  while (i < shape.length) {
    const command = int();
    if ((command & 7) === 7) continue;
    for (let n = command >> 3; n > 0; n--) {
      x += step();
      y += step();
      if ((command & 7) === 1) out.push([[x, y]]);
      else out.at(-1)!.push([x, y]);
    }
  }
  return out;
}

export function shapeOf(lines: readonly Point[][]): Uint8Array {
  const out: number[] = [];
  let [x, y] = [0, 0];
  const int = (n: number) => {
    for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) + 128);
    out.push(n);
  };
  const to = (p: Point) => {
    for (const d of [p[0] - x, p[1] - y]) int(d < 0 ? -d * 2 - 1 : d * 2);
    [x, y] = p;
  };
  for (const line of lines) {
    int(9);
    to(line[0]!);
    int((line.length - 1) * 8 + 2);
    line.slice(1).forEach(to);
  }
  return Uint8Array.from(out);
}
