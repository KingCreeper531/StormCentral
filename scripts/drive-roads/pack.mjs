/**
 * Joins the pieces build.py left in ./flat into a graph of junctions and the stretches between them, and writes the file
 * the drive server reads (drive-server/roads.ts): node pack.mjs <file>, in the folder build.py worked in.
 *
 * A stretch's time is the posted speed's, 5 % more off the motorways, and 2 seconds for each junction: set on 15 trips
 * with published driving times and checked on 15 others (drive-weather/README.md; check.ts does it again).
 */
import fs from "node:fs";

/** What it takes more than at the posted speed on anything but a motorway, and at each junction there (seconds). */
const SLOWER = 1.05;
const JUNCTION_S = 2;

// The file's units, as roads.ts reads them.
/** Times are in fifths of a second, lengths in tens of metres. */
const TICKS = 5;
const LENGTH_M = 10;
/** Corners lie on a grid of 2000 to a degree. One closer than this (degrees) to the line without it is left out. */
const STEPS = 2000;
const STRAIGHT = 5e-4;
/** Stretches are found by squares of a twentieth of a degree, counted from this corner, so many to a row. */
const CELLS = 20;
const SOUTH = 24;
const WEST = -126;
const ROW = 1200;
/** A long straight is looked at every so many parts of a degree, so that it's in each square it crosses. */
const EVERY = 30;
const MOTORWAY = 0;
const SECONDARY = 3;
const MOST = 65_535;

const TYPES = { i4: Int32Array, f4: Float32Array, u1: Uint8Array, u2: Uint16Array };
function column(name, type) {
  const bytes = fs.readFileSync(`flat/${name}`);
  return new TYPES[type](bytes.buffer, bytes.byteOffset, bytes.length / TYPES[type].BYTES_PER_ELEMENT);
}

const meta = JSON.parse(fs.readFileSync("flat/meta.json", "utf8"));
/** For each piece: its two ends, metres, class, km/h there and back (0: not that way), junctions, and the number of its road. */
const from = column("a", "i4");
const to = column("b", "i4");
const metres = column("l", "f4");
const roadClass = column("cl", "u1");
const speedThere = column("vf", "f4");
const speedBack = column("vb", "f4");
const junctions = column("j", "u2");
const ref = column("ref", "i4");
/** Where its corners begin in `corners` (longitude, latitude). */
const cornersAt = column("goff", "i4");
const corners = column("g", "f4");
const pieceCount = from.length;
const nodeCount = meta.n;

/** Turns counts, each one place further on, into where each begins. */
function sumUp(counts) {
  for (let i = 1; i < counts.length; i++) counts[i] += counts[i - 1];
  return counts;
}

/** The pieces at each node: those of node x are `list[start[x]]` to `list[start[x + 1] - 1]`. */
function piecesByNode(used) {
  const start = new Int32Array(nodeCount + 1);
  for (let e = 0; e < pieceCount; e++) {
    if (!used[e]) continue;
    start[from[e] + 1]++;
    start[to[e] + 1]++;
  }
  sumUp(start);
  const list = new Int32Array(start[nodeCount]);
  const next = start.slice(0, nodeCount);
  for (let e = 0; e < pieceCount; e++) {
    if (!used[e]) continue;
    list[next[from[e]]++] = e;
    list[next[to[e]]++] = e;
  }
  return { start, list };
}

/** Whether a piece may be driven away from one of its ends, and towards it. */
const leaves = (e, node) => (from[e] === node ? speedThere[e] : speedBack[e]) > 0;
const arrives = (e, node) => (from[e] === node ? speedBack[e] : speedThere[e]) > 0;
const otherEnd = (e, node) => (from[e] === node ? to[e] : from[e]);

/** Every node that can be driven to from `first`, or (`backwards`) that it can be driven to from. */
function reached({ start, list }, first, backwards) {
  const seen = new Uint8Array(nodeCount);
  seen[first] = 1;
  const waiting = [first];
  while (waiting.length) {
    const node = waiting.pop();
    for (let k = start[node]; k < start[node + 1]; k++) {
      const e = list[k];
      const next = otherEnd(e, node);
      if (seen[next] || !(backwards ? arrives(e, node) : leaves(e, node))) continue;
      seen[next] = 1;
      waiting.push(next);
    }
  }
  return seen;
}

/** The pieces that hang together: whoever drives in on one gets out again. Islands and dead one-way streets go. */
function connected() {
  const used = new Uint8Array(pieceCount);
  for (let e = 0; e < pieceCount; e++) used[e] = roadClass[e] <= SECONDARY ? 1 : 0;
  // From a place in the middle of the country.
  const middle = used.findIndex((u, e) => u && roadClass[e] === MOTORWAY && meta.refs[ref[e]] === "I 70");
  const all = piecesByNode(used);
  const there = reached(all, from[middle], false);
  const back = reached(all, from[middle], true);
  const both = (node) => there[node] && back[node];
  for (let e = 0; e < pieceCount; e++) if (used[e] && !(both(from[e]) && both(to[e]))) used[e] = 0;
  return used;
}

/**
 * The stretches from one junction to the next. A node with two pieces, where the road only goes on, isn't a junction.
 * A stretch has its pieces in order; one that is driven from its `to` to its `from` is `~piece`.
 */
function stretchesOf(used) {
  const { start, list } = piecesByNode(used);
  const goesOn = new Uint8Array(nodeCount);
  for (let node = 0; node < nodeCount; node++) {
    if (start[node + 1] - start[node] !== 2) continue;
    const [e, f] = [list[start[node]], list[start[node] + 1]];
    if (e === f) continue;
    const [eIn, eOut, fIn, fOut] = [arrives(e, node), leaves(e, node), arrives(f, node), leaves(f, node)];
    const bothWays = eIn && eOut && fIn && fOut;
    const oneWay = (eIn && fOut && !eOut && !fIn) || (fIn && eOut && !fOut && !eIn);
    if (bothWays || oneWay) goesOn[node] = 1;
  }

  const numbers = new Int32Array(nodeCount).fill(-1);
  let nodes = 0;
  const numberOf = (node) => {
    if (numbers[node] < 0) numbers[node] = nodes++;
    return numbers[node];
  };
  const done = new Uint8Array(pieceCount);
  const stretches = [];
  for (let first = 0; first < nodeCount; first++) {
    if (goesOn[first]) continue;
    for (let k = start[first]; k < start[first + 1]; k++) {
      if (done[list[k]]) continue;
      const pieces = [];
      let node = first;
      let e = list[k];
      for (;;) {
        done[e] = 1;
        pieces.push(from[e] === node ? e : ~e);
        node = otherEnd(e, node);
        if (!goesOn[node] || node === first) break;
        const next = list[start[node]] === e ? list[start[node] + 1] : list[start[node]];
        if (done[next]) break;
        e = next;
      }
      stretches.push({ u: numberOf(first), v: numberOf(node), pieces, ...driven(pieces) });
    }
  }
  return { nodes, stretches };
}

/** How long a stretch is (m), and what it takes there and back (seconds; 0 where it may not be driven that way). */
function driven(pieces) {
  const way = () => ({ open: true, motorway: 0, other: 0 });
  const [there, back] = [way(), way()];
  let length = 0;
  let passed = 0;
  for (const piece of pieces) {
    const turned = piece < 0;
    const e = turned ? ~piece : piece;
    const motorway = roadClass[e] === MOTORWAY;
    for (const [sum, speed] of [
      [there, turned ? speedBack[e] : speedThere[e]],
      [back, turned ? speedThere[e] : speedBack[e]],
    ]) {
      if (speed > 0) sum[motorway ? "motorway" : "other"] += (metres[e] / speed) * 3.6;
      else sum.open = false;
    }
    length += metres[e];
    if (!motorway) passed += junctions[e];
  }
  const seconds = ({ open, motorway, other }) => (open ? motorway + other * SLOWER + passed * JUNCTION_S : 0);
  return { length, there: seconds(there), back: seconds(back), goesThere: there.open, goesBack: back.open };
}

/** A stretch's corners, from its `u` to its `v`. Where two pieces meet, the corner is there twice. */
function lineOf(pieces) {
  const line = [];
  for (const piece of pieces) {
    const turned = piece < 0;
    const e = turned ? ~piece : piece;
    const [begin, end] = [cornersAt[e], cornersAt[e + 1]];
    for (let k = 0; k < end - begin; k++) {
      const at = turned ? end - 1 - k : begin + k;
      line.push([corners[2 * at], corners[2 * at + 1]]);
    }
  }
  return line;
}

/** Which corners a line needs to stay within `STRAIGHT` of itself (Douglas and Peucker). */
function needed(line) {
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const waiting = [[0, line.length - 1]];
  while (waiting.length) {
    const [a, b] = waiting.pop();
    const [ax, ay] = line[a];
    const [bx, by] = line[b];
    const squeeze = Math.cos(ay / 57.3);
    const dx = (bx - ax) * squeeze;
    const dy = by - ay;
    const long = dx * dx + dy * dy;
    let most = 0;
    let furthest = -1;
    for (let k = a + 1; k < b; k++) {
      const x = (line[k][0] - ax) * squeeze;
      const y = line[k][1] - ay;
      const part = long ? Math.max(0, Math.min(1, (x * dx + y * dy) / long)) : 0;
      const away = Math.hypot(x - part * dx, y - part * dy);
      if (away > most) [most, furthest] = [away, k];
    }
    if (most <= STRAIGHT) continue;
    keep[furthest] = 1;
    waiting.push([a, furthest], [furthest, b]);
  }
  return keep;
}

/** The lines, each corner as its difference from the one before, in as few bytes as it takes. */
function packLines(lines) {
  const bytes = [];
  const starts = new Uint32Array(lines.length + 1);
  const put = (value) => {
    let rest = value < 0 ? -2 * value - 1 : 2 * value;
    while (rest > 127) {
      bytes.push((rest & 127) | 128);
      rest = Math.floor(rest / 128);
    }
    bytes.push(rest);
  };
  lines.forEach((line, i) => {
    const keep = needed(line);
    let [x, y] = [0, 0];
    line.forEach(([lon, lat], k) => {
      if (!keep[k]) return;
      const [nextX, nextY] = [Math.round(lon * STEPS), Math.round(lat * STEPS)];
      put(nextX - x);
      put(nextY - y);
      [x, y] = [nextX, nextY];
    });
    starts[i + 1] = bytes.length;
  });
  return { bytes: Uint8Array.from(bytes), starts };
}

/** Which stretches lie in each square: the squares in order, where each one's begin, and the stretches. */
function bySquare(lines) {
  const squares = new Map();
  lines.forEach((line, i) => {
    const seen = new Set();
    const add = (lon, lat) => {
      const square = Math.floor((lat - SOUTH) * CELLS) * ROW + Math.floor((lon - WEST) * CELLS);
      if (seen.has(square)) return;
      seen.add(square);
      if (!squares.has(square)) squares.set(square, []);
      squares.get(square).push(i);
    };
    line.forEach(([lon, lat], k) => {
      if (k) {
        const [lonBefore, latBefore] = line[k - 1];
        const parts = Math.ceil(Math.max(Math.abs(lon - lonBefore), Math.abs(lat - latBefore)) * EVERY);
        for (let p = 1; p < parts; p++) add(lonBefore + ((lon - lonBefore) * p) / parts, latBefore + ((lat - latBefore) * p) / parts);
      }
      add(lon, lat);
    });
  });
  const keys = [...squares.keys()].sort((a, b) => a - b);
  const starts = new Uint32Array(keys.length + 1);
  const list = [];
  keys.forEach((key, i) => {
    for (const stretch of squares.get(key)) list.push(stretch);
    starts[i + 1] = list.length;
  });
  return { keys: Uint32Array.from(keys), starts, list: Uint32Array.from(list) };
}

/** The number of the road that most of a stretch belongs to. */
function mainRef(pieces) {
  const length = new Map();
  for (const piece of pieces) {
    const e = piece < 0 ? ~piece : piece;
    length.set(ref[e], (length.get(ref[e]) ?? 0) + metres[e]);
  }
  return [...length].sort((a, b) => b[1] - a[1])[0][0];
}

/** The ways out of each node and into it: twice the stretch's number, and one more where it's driven from `v` to `u`. */
function arcsOf(nodes, stretches) {
  const arcs = stretches.flatMap(({ u, v, goesThere, goesBack }, i) => [...(goesThere ? [[u, v, 2 * i]] : []), ...(goesBack ? [[v, u, 2 * i + 1]] : [])]);
  const sorted = (end) => {
    const starts = new Uint32Array(nodes + 1);
    for (const arc of arcs) starts[arc[end] + 1]++;
    sumUp(starts);
    const list = new Int32Array(arcs.length);
    const next = starts.slice();
    for (const arc of arcs) list[next[arc[end]]++] = arc[2];
    return { starts, list };
  };
  return { count: arcs.length, out: sorted(0), into: sorted(1) };
}

const { nodes, stretches } = stretchesOf(connected());
const lines = stretches.map((s) => lineOf(s.pieces));
const arcs = arcsOf(nodes, stretches);
const packed = packLines(lines);
const squares = bySquare(lines);
const small = (value) => Math.min(MOST, Math.round(value));

/** By the names roads.ts knows them by. */
const parts = {
  deg: arcs.out.starts,
  rdeg: arcs.into.starts,
  arc: arcs.out.list,
  rarc: arcs.into.list,
  u: Uint32Array.from(stretches, (s) => s.u),
  v: Uint32Array.from(stretches, (s) => s.v),
  tf: Uint16Array.from(stretches, (s) => small(s.there * TICKS)),
  tb: Uint16Array.from(stretches, (s) => small(s.back * TICKS)),
  L: Uint16Array.from(stretches, (s) => small(s.length / LENGTH_M)),
  ref: Uint16Array.from(stretches, (s) => mainRef(s.pieces)),
  off: packed.starts,
  geo: packed.bytes,
  ck: squares.keys,
  cs: squares.starts,
  ce: squares.list,
};
const head = Buffer.from(
  JSON.stringify({
    built: JSON.parse(fs.readFileSync("flat/release.json", "utf8")).release,
    N: nodes,
    M: stretches.length,
    A: arcs.count,
    refs: meta.refs,
    parts: Object.entries(parts).map(([name, part]) => [name, part.constructor.name, part.length]),
  }),
);
/** Every part begins at a multiple of 8. */
const filler = (length) => Buffer.alloc((8 - (length % 8)) % 8);
const file = process.argv[2] ?? "roads.bin";
fs.writeFileSync(
  file,
  Buffer.concat([
    Buffer.from(Uint32Array.of(head.length, 0).buffer),
    head,
    filler(head.length),
    ...Object.values(parts).flatMap((part) => [Buffer.from(part.buffer, part.byteOffset, part.byteLength), filler(part.byteLength)]),
  ]),
);

const longest = stretches.reduce((most, s) => Math.max(most, s.there, s.back), 0);
if (longest * TICKS > MOST) console.warn(`A stretch takes ${Math.round(longest)} s, more than the file can say`);
console.log(`${stretches.length} stretches, ${arcs.count} ways over them, ${meta.refs.length} road numbers, ${(fs.statSync(file).size / 1e6).toFixed(1)} MB: ${Object.entries(parts).map(([name, part]) => `${name} ${(part.byteLength / 1e6).toFixed(1)}`).join(", ")}`);
