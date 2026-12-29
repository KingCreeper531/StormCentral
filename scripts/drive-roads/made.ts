/** A country of made-up roads, half a degree apart, to try the drive server without the real ones: made.ts <file> (.github/workflows/worker-test.yml). */
import { writeFileSync } from "node:fs";
import { type Edge, fileOf } from "../../drive-server/made-roads";

const [ROWS, COLUMNS] = [45, 105];
const at = (r: number, c: number): [number, number] => [26 + r / 2, -122 + c / 2];
/** With as many bends as a real highway has. */
const bent = ([a, b]: [number, number], [c, d]: [number, number]): [number, number][] =>
  Array.from({ length: 13 }, (_, i) => [a + ((c - a) * i) / 12 + (i % 12 ? 0.01 * Math.sin(i * 2) : 0), b + ((d - b) * i) / 12 + (i % 12 ? 0.01 * Math.cos(i * 3) : 0)]);
const edges: Edge[] = [];
const join = (r: number, c: number, r2: number, c2: number, ref: string) => edges.push({ u: r * COLUMNS + c, v: r2 * COLUMNS + c2, line: bent(at(r, c), at(r2, c2)), there: 1800, back: 1800, km: 50, ref });
for (let r = 0; r < ROWS; r++)
  for (let c = 0; c < COLUMNS; c++) {
    if (c + 1 < COLUMNS) join(r, c, r, c + 1, `US ${2 * r + 2}`);
    if (r + 1 < ROWS) join(r, c, r + 1, c, `US ${2 * c + 1}`);
  }
writeFileSync(process.argv[2]!, fileOf(ROWS * COLUMNS, edges));
