/** Made-up roads, for the tests only. */
export interface Edge { u: number; v: number; line: [lat: number, lon: number][]; there: number; back: number; km: number; ref: string }

/** A file as scripts/drive-roads/pack.mjs writes it, of a few roads. `there` and `back`: seconds, 0 when it may not be driven that way. */
export function fileOf(n: number, edges: Edge[]): Buffer {
  const refs = ["", ...new Set(edges.map((e) => e.ref))];
  const sorted = (from: (e: Edge, back: boolean) => number) => {
    const by = Array.from({ length: n }, () => [] as number[]);
    edges.forEach((e, i) => {
      if (e.there) by[from(e, false)]!.push(2 * i);
      if (e.back) by[from(e, true)]!.push(2 * i + 1);
    });
    let sum = 0;
    return { starts: Uint32Array.from([0, ...by.map((l) => (sum += l.length))]), arcs: Int32Array.from(by.flat()) };
  };
  const out = sorted((e, back) => (back ? e.v : e.u));
  const into = sorted((e, back) => (back ? e.u : e.v));
  const geo: number[] = [];
  const off = [0];
  const cells = new Map<number, Set<number>>();
  edges.forEach((e, i) => {
    let [x, y] = [0, 0];
    const put = (v: number) => {
      let z = v < 0 ? -2 * v - 1 : 2 * v;
      for (; z > 127; z = Math.floor(z / 128)) geo.push((z % 128) + 128);
      geo.push(z);
    };
    e.line.forEach(([lat, lon], k) => {
      const [X, Y] = [Math.round(lon * 2000), Math.round(lat * 2000)];
      put(X - x);
      put(Y - y);
      [x, y] = [X, Y];
      const [la, lo] = e.line[Math.max(0, k - 1)]!;
      for (let s = 0; s <= 50; s++) {
        const id = Math.floor((la + ((lat - la) * s) / 50 - 24) * 20) * 1200 + Math.floor((lo + ((lon - lo) * s) / 50 + 126) * 20);
        cells.set(id, (cells.get(id) ?? new Set()).add(i));
      }
    });
    off.push(geo.length);
  });
  const ck = [...cells.keys()].sort((a, b) => a - b);
  let sum = 0;
  const parts = {
    deg: out.starts, rdeg: into.starts, arc: out.arcs, rarc: into.arcs,
    u: Uint32Array.from(edges, (e) => e.u), v: Uint32Array.from(edges, (e) => e.v),
    tf: Uint16Array.from(edges, (e) => e.there * 5), tb: Uint16Array.from(edges, (e) => e.back * 5), L: Uint16Array.from(edges, (e) => e.km * 100), ref: Uint16Array.from(edges, (e) => refs.indexOf(e.ref)),
    off: Uint32Array.from(off), geo: Uint8Array.from(geo), ck: Uint32Array.from(ck), cs: Uint32Array.from([0, ...ck.map((k) => (sum += cells.get(k)!.size))]), ce: Uint32Array.from(ck.flatMap((k) => [...cells.get(k)!])),
  };
  const head = Buffer.from(JSON.stringify({ N: n, refs, built: "test", parts: Object.entries(parts).map(([k, v]) => [k, v.constructor.name, v.length]) }));
  const padded = (b: Buffer) => Buffer.concat([b, Buffer.alloc((8 - (b.length % 8)) % 8)]);
  return Buffer.concat([Buffer.from(Uint32Array.of(head.length, 0).buffer), padded(head), ...Object.values(parts).map((v) => padded(Buffer.from(v.buffer, v.byteOffset, v.byteLength)))]);
}
