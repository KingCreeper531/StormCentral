// pack.ts
var KE = 4 / 3 * 6371;
var LIN = new Float64Array(256);
for (let i = 2; i < 256; i++) LIN[i] = 10 ** ((i / 2 - 33) / 10);
function load(b) {
  const e = b.indexOf(10), h = JSON.parse(new TextDecoder().decode(b.subarray(0, e)));
  return { ...h, el: Float64Array.from(h.el), at: Float64Array.from(h.at), rows: Int32Array.from(h.rows), gates: Int32Array.from(h.gates), off: Int32Array.from(h.off), data: b.slice(e + 1) };
}

// cube.ts
var K = 40;
var DZ = 0.5;
var RULE = { join: "mean", L: 100, none: 0, reach: 250, least: 5 };
var VAL = new Float32Array(256);
function inReach(box, all) {
  const s = box.north - box.rows * box.step, e = box.west + box.cols * box.step;
  return all.filter(({ p, t }) => {
    const la = Math.min(box.north, Math.max(s, p.lat)), lo = Math.min(e, Math.max(box.west, p.lon)), dy = (la - p.lat) * 111.2, dx = (lo - p.lon) * 111.2 * Math.cos(Math.max(Math.abs(la), Math.abs(p.lat)) * Math.PI / 180);
    return Math.hypot(dx, dy) < t.n * p.dr;
  });
}

// ../../app/src/lib/stormy/runtime.ts
var StormyStop = class extends Error {
  constructor(program2, why, line) {
    super(`${program2}.stormy, line ${line}: ${why === "place" ? "outside the array" : why === "zero" ? "divided by zero" : "this size doesn't fit"}`);
    this.name = "StormyStop";
  }
};
var forced;
var NAMES = { u8: ["Uint8Array", "Uint8ClampedArray"], i8: ["Int8Array"], u16: ["Uint16Array"], i16: ["Int16Array"], i32: ["Int32Array"], u32: ["Uint32Array"], f32: ["Float32Array"], f64: ["Float64Array"], bool: [] };
var PAD = 1024;
var KEEP = 16 * 1024 * 1024;
var REST_MS = 5e3;
var view = new DataView(new ArrayBuffer(8));
var helpers = (name) => ({
  i32: (x) => x > 2147483647 ? 2147483647 : x < -2147483648 ? -2147483648 : x | 0,
  u32: (x) => x >= 4294967295 ? 4294967295 : x > 0 ? x >>> 0 : 0,
  nearest: (x) => {
    if (!(Math.abs(x) < 4503599627370496)) return x;
    const f2 = Math.floor(x);
    const d = x - f2;
    const r = d < 0.5 || d === 0.5 && f2 % 2 === 0 ? f2 : f2 + 1;
    return r === 0 && x < 0 ? -0 : r === 0 ? x * 0 : r;
  },
  copysign: (x, y) => {
    view.setFloat64(0, y);
    return view.getUint8(0) > 127 ? -Math.abs(x) : Math.abs(x);
  },
  bits: (x) => {
    view.setFloat32(0, x);
    return view.getUint32(0);
  },
  fromBits: (x) => {
    view.setUint32(0, x);
    return view.getFloat32(0);
  },
  stop: (why, line) => new StormyStop(name, why, line),
  fail: (text) => new Error(text)
});
var isHeld = (x) => typeof x.at === "number" && ArrayBuffer.isView(x.array);
var arrayOf = (x) => isHeld(x) ? x.array : x;
function number(kind, v) {
  const x = Number(v);
  return kind === "bool" ? !!v : kind === "i32" ? x | 0 : kind === "u32" ? x >>> 0 : kind === "f32" ? Math.fround(x) : x;
}
function unpack(program2, fn, shape, args) {
  const arrays = [];
  const flat = [];
  const bad = (text) => new TypeError(`${program2}.${fn}: ${text}`);
  const take = (from, kind, out, name, need = 0) => {
    const a = arrayOf(from);
    if (!NAMES[kind].includes(a.constructor.name)) throw bad(`${name} should be a ${NAMES[kind][0]}`);
    if (!(a.length >= need)) throw bad(`${name} is too short`);
    flat.push({ array: arrays.push({ from, out, name }) - 1 });
  };
  const count = (n, name) => {
    if (!Number.isInteger(n) || n < 0 || n > 2147483647) throw bad(`${name} should be a whole number`);
    flat.push(n);
  };
  shape.params.forEach((p, i) => {
    const v = args[i];
    if (p.shape === "value") return void flat.push(number(p.num, v));
    if (p.shape === "list") {
      take(v, p.num, p.out, p.name);
      return void flat.push(arrayOf(v).length);
    }
    const g = v;
    const [rows, cols] = p.shape === "grid" ? [g.rows, g.cols] : [g.radials, g.gates];
    take(g.data, p.num, p.out, p.name, rows * cols);
    count(rows, `${p.name}'s ${p.shape === "grid" ? "rows" : "radials"}`);
    count(cols, `${p.name}'s ${p.shape === "grid" ? "cols" : "gates"}`);
    if (p.shape === "sweep") {
      take(g.next, "i32", false, `${p.name}.next`, rows);
      take(g.prev, "i32", false, `${p.name}.prev`, rows);
    }
  });
  arrays.forEach((a, i) => {
    if (!a.out) return;
    const x = arrayOf(a.from);
    arrays.forEach((b, j) => {
      const y = arrayOf(b.from);
      if (i !== j && x.buffer === y.buffer && x.byteOffset < y.byteOffset + y.byteLength && y.byteOffset < x.byteOffset + x.byteLength) throw bad(`${a.name} is written to, so ${b.name} can't be the same array`);
    });
  });
  return { arrays, flat };
}
var result = (shape, got) => {
  if (!shape.returns.length) return void 0;
  const fix = (kind, v) => kind === "bool" ? !!v : kind === "u32" ? v >>> 0 : v;
  return shape.returns.length === 1 ? fix(shape.returns[0], got) : shape.returns.map((k, i) => fix(k, got[i]));
};
function program(source) {
  const { name, shapes } = source;
  let compiled;
  let kept2 = null;
  let rest;
  let plain2 = null;
  const bytes = () => Uint8Array.from(atob(source.wasm), (c) => c.charCodeAt(0));
  const imports = { math: { ...Object.fromEntries(["sin", "cos", "tan", "asin", "acos", "atan", "atan2", "exp", "log", "log2", "log10", "pow", "hypot"].map((n) => [n, Math[n]])), fmod: (a, b) => a % b } };
  const start = () => {
    if (kept2) return kept2;
    try {
      if (compiled === void 0) compiled = new WebAssembly.Module(bytes());
      if (compiled) return kept2 = new WebAssembly.Instance(compiled, imports).exports;
    } catch {
      compiled = null;
    }
    return null;
  };
  const inJs = () => {
    if (plain2) {
      plain2.reset();
      return plain2.job;
    }
    const made = source.js(helpers(name));
    const fns = made;
    const job = { hold: (array) => ({ array, at: -1 }), read: () => {
    }, room: (kind, n) => ({ array: new kind(n), at: -1 }) };
    for (const [fn, shape] of Object.entries(shapes))
      job[fn] = (...args) => {
        const { arrays, flat } = unpack(name, fn, shape, args);
        return result(shape, fns[fn](...flat.map((x) => typeof x === "object" ? arrayOf(arrays[x.array].from) : x)));
      };
    plain2 = { job, reset: made.$reset };
    return plain2.job;
  };
  const inWasm = (x) => {
    const memory = x.$memory;
    const room = (n) => {
      const at2 = x.$top.value;
      const end = at2 + n + PAD;
      if (end > memory.buffer.byteLength)
        try {
          memory.grow(Math.ceil((end - memory.buffer.byteLength) / 65536));
        } catch (e) {
          throw new GaveOut(e);
        }
      x.$top.value = at2 + n + 15 & ~15;
      return at2;
    };
    const raw2 = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const place = (a) => {
      const at2 = room(a.byteLength);
      new Uint8Array(memory.buffer, at2, a.byteLength).set(raw2(a));
      return at2;
    };
    const back = (a, at2) => raw2(a).set(new Uint8Array(memory.buffer, at2, a.byteLength));
    const space = (kind, n) => {
      const at2 = room(n * kind.BYTES_PER_ELEMENT);
      new Uint8Array(memory.buffer, at2, n * kind.BYTES_PER_ELEMENT).fill(0);
      return { get array() {
        return new kind(memory.buffer, at2, n);
      }, at: at2 };
    };
    const job = { hold: (array) => ({ array, at: place(array) }), read: (h) => back(h.array, h.at), room: space };
    for (const [fn, shape] of Object.entries(shapes))
      job[fn] = (...args) => {
        const { arrays, flat } = unpack(name, fn, shape, args);
        const top = x.$top.value;
        try {
          const at2 = arrays.map((a) => isHeld(a.from) ? a.from.at : place(a.from));
          x.$oops.value = 0;
          const got = x[fn](...flat.map((v) => typeof v === "object" ? at2[v.array] : v));
          arrays.forEach((a, i) => {
            if (a.out && !isHeld(a.from)) back(a.from, at2[i]);
          });
          return result(shape, got);
        } catch (e) {
          const code = x.$oops.value;
          if (code > 0) throw new Error(source.messages[code - 1]);
          if (code < -3) throw new StormyStop(name, ["place", "zero", "size"][-code % 4], Math.floor(-code / 4));
          throw e instanceof Error && !(e instanceof GaveOut) ? new GaveOut(e) : e;
        } finally {
          x.$top.value = top;
        }
      };
    return job;
  };
  return {
    run(job, engine = forced) {
      const x = engine === "js" ? null : start();
      if (!x) {
        if (engine === "wasm") throw new Error(`${name}: no WebAssembly here`);
        return job(inJs());
      }
      const top = x.$top.value;
      x.$reset();
      try {
        return job(inWasm(x));
      } catch (e) {
        if (!(e instanceof GaveOut)) throw e;
        kept2 = null;
        if (engine === "wasm") throw e.why;
        return job(inJs());
      } finally {
        x.$top.value = top;
        if (kept2 && kept2.$memory.buffer.byteLength > KEEP) kept2 = null;
        clearTimeout(rest);
        rest = setTimeout(() => kept2 = null, REST_MS);
        if (typeof rest === "object") rest.unref();
      }
    },
    engine: () => forced ?? (start() ? "wasm" : "js")
  };
}
var GaveOut = class extends Error {
  constructor(why) {
    super(why.message);
    this.why = why;
  }
  why;
};

// ../../app/src/lib/stormy/kernels/cube.ts
var cube = /* @__PURE__ */ program({
  name: "cube",
  shapes: { "join": { "params": [{ "name": "rows", "shape": "value", "num": "i32", "out": false }, { "name": "cols", "shape": "value", "num": "i32", "out": false }, { "name": "north", "shape": "value", "num": "f64", "out": false }, { "name": "west", "shape": "value", "num": "f64", "out": false }, { "name": "step", "shape": "value", "num": "f64", "out": false }, { "name": "dr", "shape": "value", "num": "f64", "out": false }, { "name": "least", "shape": "value", "num": "f64", "out": false }, { "name": "pick", "shape": "list", "num": "i32", "out": false }, { "name": "lat", "shape": "list", "num": "f64", "out": false }, { "name": "sl", "shape": "list", "num": "f64", "out": false }, { "name": "cl", "shape": "list", "num": "f64", "out": false }, { "name": "n", "shape": "list", "num": "i32", "out": false }, { "name": "tilts", "shape": "list", "num": "i32", "out": false }, { "name": "one", "shape": "list", "num": "i32", "out": false }, { "name": "two", "shape": "list", "num": "i32", "out": false }, { "name": "three", "shape": "list", "num": "i32", "out": false }, { "name": "tilt", "shape": "list", "num": "i32", "out": false }, { "name": "wgt", "shape": "list", "num": "f32", "out": false }, { "name": "k0", "shape": "list", "num": "u8", "out": false }, { "name": "k1", "shape": "list", "num": "u8", "out": false }, { "name": "seg", "shape": "list", "num": "u8", "out": false }, { "name": "gate", "shape": "list", "num": "i16", "out": false }, { "name": "part", "shape": "list", "num": "f32", "out": false }, { "name": "column", "shape": "list", "num": "u8", "out": false }, { "name": "off", "shape": "list", "num": "i32", "out": false }, { "name": "gates", "shape": "list", "num": "i32", "out": false }, { "name": "fine", "shape": "list", "num": "u8", "out": false }, { "name": "data", "shape": "list", "num": "u8", "out": false }, { "name": "env_north", "shape": "value", "num": "f64", "out": false }, { "name": "env_west", "shape": "value", "num": "f64", "out": false }, { "name": "env_step", "shape": "value", "num": "f64", "out": false }, { "name": "zero", "shape": "grid", "num": "f32", "out": false }, { "name": "cold", "shape": "grid", "num": "f32", "out": false }, { "name": "comp", "shape": "list", "num": "u8", "out": true }, { "name": "tops", "shape": "list", "num": "u8", "out": true }, { "name": "shi", "shape": "list", "num": "f32", "out": true }, { "name": "vil", "shape": "list", "num": "u8", "out": true }], "returns": [] } },
  messages: [],
  wasm: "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",
  js: ($) => {
    const { i32: $i32, u32: $u32, nearest: $nearest, copysign: $copysign, bits: $bits, fromBits: $fromBits, stop: $stop, fail: $fail } = $;
    function reset$() {
    }
    reset$();
    function echo(gate, gate_length, data, data_length, off, off_length, gates, gates_length, fine, fine_length, g, t, d) {
      let j = 0, row = 0, x = 0, once = 0;
      if (!(g >>> 0 < gate_length)) throw $stop("place", 9);
      j = gate[g];
      if (j < 0) {
        return 0;
      }
      if (!(t >>> 0 < fine_length)) throw $stop("place", 10);
      row = fine[t] !== 0 ? d : d >> 1;
      if (!(t >>> 0 < off_length)) throw $stop("place", 11);
      if (!(t >>> 0 < gates_length)) throw $stop("place", 11);
      once = (off[t] + Math.imul(row, gates[t]) | 0) + j | 0;
      if (!(once >>> 0 < data_length)) throw $stop("place", 11);
      x = data[once];
      if (x > 66) {
        return x * 0.5 - 33;
      }
      return 0;
    }
    function places(rows, cols, m, north, step2, dr2, least, lat, sl, sl_length, cl, cl_length, n, start, column, column_length, dist, dist_length, dir, dir_length, wet, wet_length) {
      let s1 = 0, c1 = 0, cells = 0, y = 0, la = 0, c2 = 0, a = 0, b = 0, from = 0, s = 0, x = 0, east = 0, up = 0, q = 0, i = 0, ea = 0, ua = 0, r0 = 0, z = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0, x$1 = 0, i$1 = 0, still$1 = 0, still$2 = false, still$3 = false, still$5 = 0, still$6 = 0, still$7 = 0, once = 0, once$1 = 0, once$2 = false, once$3 = 0, once$4 = false, once$5 = 0, once$6 = 0, once$7 = 0, once$8 = 0, once$9 = 0, once$10 = 0, once$11 = 0, once$12 = 0;
      once = lat * 0.017453292519943295;
      s1 = Math.sin(once);
      c1 = Math.cos(once);
      cells = Math.imul(rows, cols);
      still$1 = Math.imul(m, cells);
      s = Math.imul(m, cols);
      once$2 = 0 >= cols;
      once$1 = s;
      still$2 = once$2 || once$1 >= 0 && once$1 + cols - 1 < sl_length;
      once$3 = once$1;
      still$3 = once$2 || once$3 >= 0 && once$3 + cols - 1 < cl_length;
      still$5 = cols;
      still$6 = dist_length;
      still$7 = dir_length;
      once$4 = 0 >= rows;
      if (!(once$4 || still$2)) throw $stop("place", 29);
      if (!(once$4 || still$3)) throw $stop("place", 30);
      for (y = 0; y < rows; y += 1) {
        la = (north - (y + 0.5) * step2) * 0.017453292519943295;
        c2 = Math.cos(la);
        a = c1 * Math.sin(la);
        b = s1 * c2;
        once$9 = Math.imul(y, cols);
        from = still$1 + once$9 | 0;
        once$5 = from;
        if (!(once$2 || once$5 >= 0 && once$5 + still$5 - 1 < still$6)) throw $stop("place", 41);
        once$6 = once$5;
        if (!(once$2 || once$6 >= 0 && once$6 + still$5 - 1 < still$7)) throw $stop("place", 42);
        for (x = 0; x < cols; x++) {
          once$7 = s + x | 0;
          east = c2 * sl[once$7];
          up = a - b * cl[once$7];
          q = east * east + up * up;
          i = $i32(Math.floor(6371 * Math.sqrt(q) * (1 + q / 6) / dr2));
          ea = Math.abs(east);
          ua = Math.abs(up);
          r0 = Math.min(ea, ua) / (Math.max(ea, ua) + 1e-12);
          z = r0 * r0;
          r1 = r0 * (0.99997726 + z * (-0.33262347 + z * (0.19354346 + z * (-0.11643287 + z * (0.05265332 + z * -0.0117212)))));
          r2 = ea > ua ? 1.5707963267948966 - r1 : r1;
          r3 = up < 0 ? 3.141592653589793 - r2 : r2;
          r4 = east < 0 ? 6.283185307179586 - r3 : r3;
          once$8 = from + x | 0;
          dist[once$8] = i >= n ? -1 : i;
          dir[once$8] = Math.min(719, $i32(Math.floor(r4 * 114.59155902616465)));
        }
        for (x$1 = 0; x$1 < cols; x$1 += 1) {
          once$10 = from + x$1 | 0;
          i$1 = dist[once$10];
          if (i$1 >= 0) {
            if (!(once$10 >>> 0 < dir_length)) throw $stop("place", 47);
            once$11 = (start + Math.imul(dir[once$10] >> 1, n) | 0) + i$1 | 0;
            if (!(once$11 >>> 0 < column_length)) throw $stop("place", 47);
            if (column[once$11] >= least) {
              once$12 = once$9 + x$1 | 0;
              if (!(once$12 >>> 0 < wet_length)) throw $stop("place", 47);
              wet[once$12] = 1;
            }
          }
        }
      }
    }
    function join(rows, cols, north, west, step2, dr2, least, pick, pick_length, lat, lat_length, sl, sl_length, cl, cl_length, n, n_length, tilts, tilts_length, one, one_length, two, two_length, three, three_length, tilt, tilt_length, wgt, wgt_length, k0, k0_length, k1, k1_length, seg, seg_length, gate, gate_length, part, part_length, column, column_length, off, off_length, gates, gates_length, fine, fine_length, data, data_length, env_north, env_west, env_step, zero, zero_rows, zero_cols, cold, cold_rows, cold_cols, comp, comp_length, tops, tops_length, shi, shi_length, vil, vil_length) {
      let cells = 0, dist_size = 0, dist = null, dir = null, wet = null, sum_ = null, wt = null, v = null, m = 0, r = 0, c = 0, m$1 = 0, i = 0, r$1 = 0, at2 = 0, a = 0, z = 0, w = 0, d = 0, count = 0, g0 = 0, s0 = 0, t0 = 0, p0 = 0, echo$1 = 0, lo = 0, t = 0, hi = 0, echo$2 = 0, more = 0, from = 0, to$4 = 0, k = 0, best = 0, run = 0, k$1 = 0, either = 0, q = 0, h = 0, th = 0, k$2 = 0, u = 0, either$1 = 0, more$1 = 0, s = 0, k$3 = 0, la = 0, ln = 0, ey = 0, ex = 0, h0 = 0, h2 = 0, s$1 = 0, k$4 = 0, q$1 = 0, z$1 = 0, warm = 0, strong = 0, still = 0, still$2 = 0, still$3 = 0, still$4 = 0, still$5 = 0, still$6 = 0, still$8 = 0, still$9 = 0, still$10 = 0, still$11 = 0, still$12 = false, still$13 = 0, still$14 = 0, once = 0, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = 0, once$5 = false, once$6 = 0, once$7 = 0, once$8 = 0, once$9 = 0, once$10 = 0, still$15 = null, still$16 = null, still$17 = null, still$18 = null, still$19 = null, still$20 = null, still$21 = null, still$22 = null, still$23 = null, still$24 = null, still$25 = null, still$26 = null, still$27 = null, still$28 = null, still$29 = null, still$30 = null, still$31 = null, still$32 = null, once$11 = false;
      cells = Math.imul(rows, cols);
      dist_size = Math.imul(pick_length, cells);
      if (!(dist_size >= 0 && dist_size * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 55);
      dist = new Int32Array(dist_size);
      if (!(dist_size >= 0 && dist_size * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 56);
      dir = new Int32Array(dist_size);
      if (!(cells >= 0 && cells * Uint8Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 57);
      wet = new Uint8Array(cells);
      if (!(40 >= 0 && 40 * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 58);
      sum_ = new Float64Array(40);
      if (!(41 >= 0 && 41 * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 59);
      wt = new Float64Array(41);
      if (!(41 >= 0 && 41 * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 60);
      v = new Float64Array(41);
      still = $i32(66 + 2 * least);
      still$15 = sl;
      still$16 = cl;
      still$17 = column;
      still$18 = dist;
      still$19 = dir;
      still$20 = wet;
      for (m = 0; m < pick_length; m += 1) {
        r = pick[m];
        if (!(r >>> 0 < lat_length)) throw $stop("place", 63);
        if (!(r >>> 0 < n_length)) throw $stop("place", 63);
        if (!(r >>> 0 < one_length)) throw $stop("place", 63);
        places(rows, cols, m, north, step2, dr2, still, lat[r], still$15, sl_length, still$16, cl_length, n[r], Math.imul(one[r], 360), still$17, column_length, still$18, dist_size, still$19, dist_size, still$20, cells);
      }
      still$6 = part_length;
      still$12 = cols !== 0;
      still$13 = zero_rows + -1 | 0;
      still$14 = zero_cols + -1 | 0;
      still$31 = sum_;
      still$32 = wt;
      still$26 = gate;
      still$27 = data;
      still$28 = off;
      still$29 = gates;
      still$30 = fine;
      still$21 = gate;
      still$22 = data;
      still$23 = off;
      still$24 = gates;
      still$25 = fine;
      for (c = 0; c < cells; c += 1) {
        if (wet[c] !== 0) {
          still$31.fill(0, 0, 40);
          still$32.fill(0, 0, 41);
          for (m$1 = 0; m$1 < pick_length; m$1 += 1) {
            once = Math.imul(m$1, cells) + c | 0;
            if (!(once$11 = once >>> 0 < dist_size)) throw $stop("place", 70);
            i = dist[once];
            if (i >= 0) {
              r$1 = pick[m$1];
              if (!(r$1 >>> 0 < one_length)) throw $stop("place", 73);
              at2 = one[r$1] + i | 0;
              if (!(at2 >>> 0 < k0_length)) throw $stop("place", 74);
              a = k0[at2];
              if (!(at2 >>> 0 < k1_length)) throw $stop("place", 75);
              z = k1[at2];
              if (a < z) {
                if (!(at2 >>> 0 < wgt_length)) throw $stop("place", 77);
                w = wgt[at2];
                if (!(a >>> 0 < 41)) throw $stop("place", 78);
                once$1 = w;
                wt[a] = wt[a] + once$1;
                if (!(z >>> 0 < 41)) throw $stop("place", 79);
                wt[z] = wt[z] - once$1;
                if (!once$11) throw $stop("place", 80);
                d = dir[once];
                if (!(r$1 >>> 0 < n_length)) throw $stop("place", 81);
                once$2 = (Math.imul(one[r$1], 360) + Math.imul(d >> 1, n[r$1]) | 0) + i | 0;
                if (!(once$2 >>> 0 < column_length)) throw $stop("place", 81);
                if (column[once$2] !== 0) {
                  if (!(r$1 >>> 0 < tilts_length)) throw $stop("place", 82);
                  count = tilts[r$1];
                  if (!(r$1 >>> 0 < two_length)) throw $stop("place", 83);
                  g0 = two[r$1] + Math.imul(i, count) | 0;
                  if (!(r$1 >>> 0 < three_length)) throw $stop("place", 84);
                  s0 = three[r$1] + Math.imul(i, count + 1 | 0) | 0;
                  if (!(r$1 >>> 0 < tilt_length)) throw $stop("place", 85);
                  t0 = tilt[r$1];
                  p0 = Math.imul(at2, 40);
                  echo$1 = echo(still$26, gate_length, still$27, data_length, still$28, off_length, still$29, gates_length, still$30, fine_length, g0, t0, d);
                  lo = echo$1;
                  still$2 = g0 + 1 | 0;
                  still$3 = t0 + 1 | 0;
                  still$4 = s0 + 1 | 0;
                  still$5 = p0;
                  for (t = 0; t < count; t += 1) {
                    hi = lo;
                    if ((t + 1 | 0) < count) {
                      echo$2 = echo(still$21, gate_length, still$22, data_length, still$23, off_length, still$24, gates_length, still$25, fine_length, t + still$2 | 0, t + still$3 | 0, d);
                      hi = echo$2;
                    }
                    if (lo > 0 ? true : hi > 0) {
                      more = hi - lo;
                      once$3 = s0 + t | 0;
                      if (!(once$3 >>> 0 < seg_length)) throw $stop("place", 93);
                      once$4 = t + still$4 | 0;
                      if (!(once$4 >>> 0 < seg_length)) throw $stop("place", 93);
                      from = seg[once$3];
                      to$4 = seg[once$4];
                      once$5 = from >= to$4;
                      if (!(once$5 || from >= 0 && to$4 - 1 < 40)) throw $stop("place", 93);
                      if (!(once$5 || still$5 + from >= 0 && still$5 + to$4 - 1 < still$6)) throw $stop("place", 93);
                      for (k = from; k < to$4; k += 1) {
                        sum_[k] = sum_[k] + once$1 * (lo + more * part[p0 + k | 0]);
                      }
                    }
                    lo = hi;
                  }
                }
              }
            }
          }
          best = -99;
          run = 0;
          for (k$1 = 0; k$1 < 40; k$1 += 1) {
            run = run + wt[k$1];
            if (run > 1e-7) {
              either = sum_[k$1] / run;
            } else {
              either = -99;
            }
            q = either;
            v[k$1] = q;
            best = Math.max(best, q);
          }
          v[40] = -99;
          if (!(best < least)) {
            if (!(c >>> 0 < comp_length)) throw $stop("place", 108);
            comp[c] = $i32(Math.floor((best + 33) * 2 + 0.5)) & 255;
            still$8 = Math.imul(c, 4);
            L12: for (h = 0; h < 4; h += 1) {
              th = h === 0 ? 18 : h === 1 ? 30 : h === 2 ? 50 : 60;
              once$6 = th;
              if (best < once$6) {
                break L12;
              }
              k$2 = 39;
              L14: for (; ; ) {
                if (!(k$2 >>> 0 < 41)) throw $stop("place", 113);
                if (!(v[k$2] < once$6)) {
                  break L14;
                }
                k$2 = k$2 + -1 | 0;
              }
              once$7 = k$2 + 1 | 0;
              if (!(once$7 >>> 0 < 41)) throw $stop("place", 114);
              u = v[once$7];
              if (u > -99) {
                if (!(k$2 >>> 0 < 41)) throw $stop("place", 115);
                once$8 = v[k$2];
                either$1 = (once$8 - once$6) / (once$8 - u) * 0.5;
              } else {
                either$1 = 0;
              }
              more$1 = either$1;
              once$9 = still$8 + h | 0;
              if (!(once$9 >>> 0 < tops_length)) throw $stop("place", 116);
              tops[once$9] = $i32(Math.floor(Math.min(255, (once$7 * 0.5 + more$1) * 10) + 0.5)) & 255;
            }
            if (best >= 18) {
              s = 0;
              for (k$3 = 0; k$3 < 40; k$3 += 1) {
                once$10 = v[k$3];
                if (once$10 >= 18) {
                  if (!(k$3 >>> 0 < 41)) throw $stop("place", 120);
                  s = s + 172e-5 * Math.exp(Math.min(56, once$10) * 0.1315762910282312);
                }
              }
              if (!(c >>> 0 < vil_length)) throw $stop("place", 121);
              vil[c] = $i32(Math.floor(Math.min(255, s * 2) + 0.5)) & 255;
            }
            if (best > 40) {
              if (!still$12) throw $stop("zero", 124);
              la = north - ((c / cols | 0) + 0.5) * step2;
              ln = west + ((c % cols | 0) + 0.5) * step2;
              ey = Math.max(0, Math.min(still$13, $i32(Math.floor((env_north - la) / env_step))));
              ex = Math.max(0, Math.min(still$14, $i32(Math.floor((ln - env_west) / env_step))));
              if (!(ey >>> 0 < zero_rows)) throw $stop("place", 128);
              if (!(ex >>> 0 < zero_cols)) throw $stop("place", 128);
              h0 = zero[Math.imul(ey, zero_cols) + ex | 0];
              if (!(ey >>> 0 < cold_rows)) throw $stop("place", 129);
              if (!(ex >>> 0 < cold_cols)) throw $stop("place", 129);
              h2 = cold[Math.imul(ey, cold_cols) + ex | 0];
              s$1 = 0;
              still$9 = h0;
              still$10 = h2;
              still$11 = still$10 - still$9;
              for (k$4 = 0; k$4 < 40; k$4 += 1) {
                q$1 = v[k$4];
                z$1 = (k$4 + 1 | 0) * 0.5;
                if (!(q$1 <= 40 ? true : z$1 <= still$9)) {
                  warm = z$1 >= still$10 ? 1 : (z$1 - still$9) / still$11;
                  strong = q$1 >= 50 ? 1 : (q$1 - 40) / 10;
                  s$1 = s$1 + warm * strong * 25e-4 * Math.exp(0.19341714781149985 * q$1);
                }
              }
              if (!(c >>> 0 < shi_length)) throw $stop("place", 139);
              shi[c] = 0.1 * s$1;
            }
          }
        }
      }
    }
    return { $reset: reset$, join };
  }
});

// fast.ts
function tab(p, rule2) {
  const T = p.el.length, n = Math.ceil(Math.min(rule2.reach, p.reach) / p.dr), t0 = { n, T, wgt: new Float32Array(n), k0: new Uint8Array(n), k1: new Uint8Array(n), seg: new Uint8Array(n * (T + 1)), gate: new Int16Array(n * T).fill(-1), part: new Float32Array(n * K), column: new Uint8Array(360 * n), kf: new Uint8Array(n).fill(K) }, hs = new Float64Array(T), cs = Array.from(p.el, (e) => [Math.cos(e * Math.PI / 180), e * Math.PI / 180]);
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) * p.dr, f2 = s / KE, half = s * 0.5 * Math.PI / 180, sf = KE * Math.sin(f2);
    let last = -1;
    t0.wgt[i] = Math.exp(-((s / rule2.L) ** 2)) + 1e-6;
    for (let t = 0; t < T; t++) {
      const c = Math.cos(cs[t][1] + f2);
      hs[t] = KE * cs[t][0] / c - KE + p.h;
      const g = Math.floor(sf / c / p.dr);
      if (g < p.gates[t]) {
        t0.gate[i * T + t] = g;
        last = t;
      }
    }
    let up = 0;
    while (up <= last && t0.gate[i * T + up] >= 0) up++;
    let k = Math.max(0, Math.ceil((hs[0] - half) / DZ) - 1);
    const end = up === 0 ? k : Math.min(K, Math.floor((up === T ? hs[T - 1] + half : hs[up]) / DZ - 1e-9));
    t0.k0[i] = k;
    t0.k1[i] = Math.max(k, end);
    for (let t = 0; t <= T; t++) {
      t0.seg[i * (T + 1) + t] = Math.min(k, t0.k1[i]);
      if (t < up) while (k < end && (t === T - 1 || (k + 1) * DZ < hs[t + 1])) {
        const z = (k + 1) * DZ;
        t0.part[i * K + k] = z <= hs[t] || t + 1 >= up ? 0 : (z - hs[t]) / (hs[t + 1] - hs[t]);
        k++;
      }
    }
    if (rule2.fill !== void 0 && s < 45 && up === T) {
      t0.kf[i] = t0.k1[i];
      for (let q = t0.k1[i]; q < K; q++) t0.part[i * K + q] = rule2.fill * Math.max(0, (q + 1) * DZ - hs[T - 1]);
    }
  }
  for (let t = 0; t < T; t++) {
    const two = p.rows[t] === 720 ? 2 : 1, ng = p.gates[t];
    for (let a = 0; a < 360; a++) for (let q = 0; q < two; q++) {
      const row = p.off[t] + (a * two + q) * ng;
      for (let i = 0; i < n; i++) {
        const g = t0.gate[i * T + t];
        if (g < 0) continue;
        const x = p.data[row + g];
        if (x > t0.column[a * n + i]) t0.column[a * n + i] = x;
      }
    }
  }
  return t0;
}
function lists(R) {
  const M = R.length, sum = (f2) => R.reduce((a2, r) => a2 + f2(r), 0), N = sum((r) => r.t.n), G = sum((r) => r.t.n * r.t.T), S2 = sum((r) => r.t.T);
  const l = { M, lat: new Float64Array(M), lon: new Float64Array(M), n: new Int32Array(M), T: new Int32Array(M), one: new Int32Array(M), two: new Int32Array(M), three: new Int32Array(M), tilt: new Int32Array(M), wgt: new Float32Array(N), k0: new Uint8Array(N), k1: new Uint8Array(N), seg: new Uint8Array(G + N), gate: new Int16Array(G), part: new Float32Array(N * K), column: new Uint8Array(360 * N), kf: new Uint8Array(N), off: new Int32Array(S2), gates: new Int32Array(S2), fine: new Uint8Array(S2), data: new Uint8Array(sum((r) => r.p.data.length)) };
  let a = 0, g = 0, s = 0, d = 0;
  R.forEach(({ p, t }, m) => {
    l.lat[m] = p.lat;
    l.lon[m] = p.lon;
    l.n[m] = t.n;
    l.T[m] = t.T;
    l.one[m] = a;
    l.two[m] = g;
    l.three[m] = g + a;
    l.tilt[m] = s;
    l.wgt.set(t.wgt, a);
    l.k0.set(t.k0, a);
    l.k1.set(t.k1, a);
    l.seg.set(t.seg, g + a);
    l.gate.set(t.gate, g);
    l.part.set(t.part, a * K);
    l.column.set(t.column, a * 360);
    l.kf.set(t.kf, a);
    for (let q = 0; q < t.T; q++) {
      l.off[s + q] = d + p.off[q];
      l.gates[s + q] = p.gates[q];
      l.fine[s + q] = p.rows[q] === 720 ? 1 : 0;
    }
    l.data.set(p.data, d);
    a += t.n;
    g += t.n * t.T;
    s += t.T;
    d += p.data.length;
  });
  return l;
}
function plain(b, l, pick, dr2, env2, least) {
  const N = b.rows * b.cols, M = pick.length, o = { comp: new Uint8Array(N), tops: new Uint8Array(N * 4), shi: new Float32Array(N), vil: new Uint8Array(N) };
  const dist = new Int16Array(M * N), dir = new Int16Array(M * N), wet = new Uint8Array(N), R = Math.PI / 180, lv = 66 + 2 * least;
  for (let m = 0; m < M; m++) {
    const q0 = pick[m], s1 = Math.sin(l.lat[q0] * R), c1 = Math.cos(l.lat[q0] * R), sl = new Float64Array(b.cols), cl = new Float64Array(b.cols), n = l.n[q0], col = l.one[q0] * 360;
    for (let x = 0; x < b.cols; x++) {
      const d = (b.west + (x + 0.5) * b.step - l.lon[q0]) * R;
      sl[x] = Math.sin(d);
      cl[x] = Math.cos(d);
    }
    for (let y = 0; y < b.rows; y++) {
      const la = (b.north - (y + 0.5) * b.step) * R, s2 = Math.sin(la), c2 = Math.cos(la), a = c1 * s2, q1 = s1 * c2;
      for (let x = 0; x < b.cols; x++) {
        const X = c2 * sl[x], Y = a - q1 * cl[x], q = X * X + Y * Y, i = Math.floor(6371 * Math.sqrt(q) * (1 + q / 6) / dr2), c = m * N + y * b.cols + x;
        if (i >= n) {
          dist[c] = -1;
          continue;
        }
        const e = turn(X, Y);
        dist[c] = i;
        dir[c] = e;
        if (l.column[col + (e >> 1) * n + i] >= lv) wet[y * b.cols + x] = 1;
      }
    }
  }
  const sum = new Float64Array(K), wt = new Float64Array(K + 1), v = new Float64Array(K + 1), sf = new Float64Array(K), wf = new Float64Array(K), soft = new Uint8Array(K + 1);
  for (let y = 0; y < b.rows; y++) for (let x = 0; x < b.cols; x++) {
    const c = y * b.cols + x;
    if (!wet[c]) continue;
    sum.fill(0);
    wt.fill(0);
    let filled = K;
    for (let m = 0; m < M; m++) {
      const i = dist[m * N + c];
      if (i < 0) continue;
      const r = pick[m], n = l.n[r], T = l.T[r], one = l.one[r] + i, w = l.wgt[one], d = dir[m * N + c];
      const a = l.k0[one], z = l.k1[one];
      if (a >= z) continue;
      wt[a] += w;
      wt[z] -= w;
      if (!l.column[l.one[r] * 360 + (d >> 1) * n + i]) continue;
      const g0 = l.two[r] + i * T, s0 = l.three[r] + i * (T + 1), t0 = l.tilt[r], p0 = one * K;
      let lo = at(l, g0, t0, d);
      for (let t = 0; t < T; t++) {
        const hi = t + 1 < T ? at(l, g0 + t + 1, t0 + t + 1, d) : lo;
        if (lo > 0 || hi > 0) {
          const e = l.seg[s0 + t + 1];
          for (let k = l.seg[s0 + t]; k < e; k++) sum[k] += w * (lo + (hi - lo) * l.part[p0 + k]);
        }
        lo = hi;
      }
      const kf = l.kf[one];
      if (kf < K && lo > 0) {
        if (filled === K) {
          sf.fill(0);
          wf.fill(0);
        }
        if (kf < filled) filled = kf;
        for (let k = kf; k < K; k++) {
          sf[k] += w * Math.max(0, lo - l.part[p0 + k]);
          wf[k] += w;
        }
      }
    }
    let best = -99, run = 0;
    for (let k = 0; k < K; k++) {
      run += wt[k];
      let q = run > 1e-7 ? sum[k] / run : -99;
      soft[k] = 0;
      if (k >= filled && q === -99 && wf[k]) {
        q = sf[k] / wf[k];
        soft[k] = 1;
      }
      v[k] = q;
      if (q > best) best = q;
    }
    v[K] = -99;
    if (best < least) continue;
    o.comp[c] = Math.floor((best + 33) * 2 + 0.5);
    for (let h = 0; h < 4; h++) {
      const th = h === 0 ? 18 : h === 1 ? 30 : h === 2 ? 50 : 60;
      if (best < th) break;
      let k = K - 1;
      while (k >= 0 && (v[k] < th || soft[k])) k--;
      if (k < 0) break;
      const u = v[k + 1];
      o.tops[c * 4 + h] = Math.floor(Math.min(255, ((k + 1) * DZ + (u > -99 ? (v[k] - th) / (v[k] - u) * DZ : 0)) * 10) + 0.5);
    }
    if (best >= 18) {
      let s = 0;
      for (let k = 0; k < K; k++) if (v[k] >= 18) s += 172e-5 * Math.exp(Math.min(56, v[k]) * 0.1315762910282312);
      o.vil[c] = Math.floor(Math.min(255, s * 2) + 0.5);
    }
    if (best > 40) {
      const la = b.north - (y + 0.5) * b.step, ln = b.west + (x + 0.5) * b.step, e = Math.min(env2.rows - 1, Math.max(0, Math.floor((env2.lat0 - la) / env2.step))) * env2.cols + Math.min(env2.cols - 1, Math.max(0, Math.floor((ln - env2.lon0) / env2.step))), h0 = env2.zero[e], h2 = env2.m20[e];
      let s = 0;
      for (let k = 0; k < K; k++) {
        const q = v[k], z = (k + 1) * DZ;
        if (q <= 40 || z <= h0) continue;
        s += (z >= h2 ? 1 : (z - h0) / (h2 - h0)) * (q >= 50 ? 1 : (q - 40) / 10) * 25e-4 * Math.exp(0.19341714781149985 * q);
      }
      o.shi[c] = 0.1 * s;
    }
  }
  return o;
}
var at = (l, g, t, d) => {
  const j = l.gate[g];
  if (j < 0) return 0;
  const x = l.data[l.off[t] + (l.fine[t] ? d : d >> 1) * l.gates[t] + j];
  return x > 66 ? x / 2 - 33 : 0;
};
var turn = (X, Y) => {
  const a = Math.abs(X), b = Math.abs(Y), q = Math.min(a, b) / (Math.max(a, b) + 1e-12), s = q * q;
  let r = q * (0.99997726 + s * (-0.33262347 + s * (0.19354346 + s * (-0.11643287 + s * (0.05265332 + s * -0.0117212)))));
  if (a > b) r = Math.PI / 2 - r;
  if (Y < 0) r = Math.PI - r;
  if (X < 0) r = 2 * Math.PI - r;
  return Math.min(719, Math.floor(r * (360 / Math.PI)));
};
function stormy(boxes2, l, dr2, env2, least, done) {
  const R = Math.PI / 180;
  cube.run((s) => {
    const h = (a) => s.hold(a), H = { n: h(l.n), T: h(l.T), one: h(l.one), two: h(l.two), three: h(l.three), tilt: h(l.tilt), wgt: h(l.wgt), k0: h(l.k0), k1: h(l.k1), seg: h(l.seg), gate: h(l.gate), part: h(l.part), column: h(l.column), off: h(l.off), gates: h(l.gates), fine: h(l.fine), data: h(l.data), lat: h(l.lat), zero: h(env2.zero), m20: h(env2.m20) };
    for (const { b, pick } of boxes2) {
      const N = b.rows * b.cols, M = pick.length, o = { comp: new Uint8Array(N), tops: new Uint8Array(N * 4), shi: new Float32Array(N), vil: new Uint8Array(N) }, sl = new Float64Array(M * b.cols), cl = new Float64Array(M * b.cols);
      for (let m = 0; m < M; m++) for (let x = 0; x < b.cols; x++) {
        const d = (b.west + (x + 0.5) * b.step - l.lon[pick[m]]) * R;
        sl[m * b.cols + x] = Math.sin(d);
        cl[m * b.cols + x] = Math.cos(d);
      }
      s.join(b.rows, b.cols, b.north, b.west, b.step, dr2, least, pick, H.lat, sl, cl, H.n, H.T, H.one, H.two, H.three, H.tilt, H.wgt, H.k0, H.k1, H.seg, H.gate, H.part, H.column, H.off, H.gates, H.fine, H.data, env2.lat0, env2.lon0, env2.step, { data: H.zero, rows: env2.rows, cols: env2.cols }, { data: H.m20, rows: env2.rows, cols: env2.cols }, o.comp, o.tops, o.shi, o.vil);
      done(b, o);
    }
  });
}

// replay.ts
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
var cpu = () => {
  const c = process.cpuUsage();
  return (c.user + c.system) / 1e3;
};
var [eng, ext, a0, a1, st, keep] = process.argv.slice(2);
var dr = ext === "a" ? 1 : 0.5;
var step = ext === "a" ? 0.01 : 5e-3;
var size = ext === "a" ? 256 : 512;
var COLS = 7e3 / (ext === "a" ? 1 : 0.5);
var ROWS = 3500 / (ext === "a" ? 1 : 0.5);
var kept = new Set((keep ?? "").split(",").filter(Boolean).map(Number));
var raw = readFileSync("../data/env_2025051703.bin");
var f = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
var env = { rows: 350, cols: 700, lat0: 55, lon0: -130, step: 0.1, zero: f.subarray(0, 245e3), m20: f.subarray(245e3) };
var rule = { ...RULE, reach: +(process.env.REACH ?? 250) };
var list = JSON.parse(readFileSync("../data/hour.json", "utf8"));
var now = /* @__PURE__ */ new Map();
var next = 0;
var S = { cycles: 0, volumes: 0, load: 0, tab: 0, lists: 0, join: 0, zip: 0, bytes: 0, blocks: 0, skipped: 0, worst: 0, most: 0, packMB: 0 };
var boxes = [];
for (let y = 0; y < ROWS; y += size) for (let x = 0; x < COLS; x += size) boxes.push({ north: 55 - y * step, west: -130 + x * step, step, rows: Math.min(size, ROWS - y), cols: Math.min(size, COLS - x) });
var swath = new Uint8Array(ROWS * COLS);
for (let T = +a0; T <= +a1; T += +st) {
  const fresh = /* @__PURE__ */ new Set();
  let t = cpu();
  for (; next < list.length && list[next][2] <= T; next++) {
    const k = list[next][0].split("/").at(-1), file = `../data/hour/${k}.${ext}.gz`;
    if (!existsSync(file)) continue;
    const p = load(gunzipSync(readFileSync(file)));
    if (!p.el.length) continue;
    const u = cpu(), tb = tab(p, rule);
    S.tab += cpu() - u;
    S.load -= cpu() - u;
    now.set(k.slice(0, 4), { p, t: tb });
    fresh.add(k.slice(0, 4));
    S.volumes++;
  }
  S.load += cpu() - t;
  const c0 = cpu(), all = [...now.values()], map = kept.has(T) ? { comp: new Uint8Array(ROWS * COLS), top: new Uint8Array(ROWS * COLS), mesh: new Uint8Array(ROWS * COLS) } : null;
  const todo = [];
  for (const b of boxes) {
    const R = inReach(b, all);
    if (!R.length) continue;
    if (!map && !R.some((r) => fresh.has(r.p.site))) {
      S.skipped++;
      continue;
    }
    todo.push({ b, pick: Int32Array.from(R, (r) => all.indexOf(r)) });
  }
  t = cpu();
  const l = lists(all);
  S.lists += cpu() - t;
  S.blocks += todo.length;
  const done = (b, o) => {
    const u = cpu(), N = b.rows * b.cols, mesh = new Uint8Array(N), top = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (o.shi[i]) mesh[i] = Math.min(255, Math.round(2.54 * Math.sqrt(o.shi[i])));
      top[i] = o.tops[i * 4];
    }
    for (const x of [o.comp, top, mesh, o.vil]) S.bytes += gzipSync(x, { level: 1 }).length;
    const y0 = Math.round((55 - b.north) / step), x0 = Math.round((b.west + 130) / step);
    for (let y = 0; y < b.rows; y++) for (let x = 0; x < b.cols; x++) {
      const i = y * b.cols + x, j = (y0 + y) * COLS + x0 + x;
      if (mesh[i] > swath[j]) swath[j] = mesh[i];
      if (map) {
        map.comp[j] = o.comp[i];
        map.top[j] = top[i];
        map.mesh[j] = mesh[i];
      }
    }
    zip += cpu() - u;
  };
  let zip = 0;
  t = cpu();
  if (eng === "stormy") stormy(todo, l, dr, env, 5, done);
  else for (const { b, pick } of todo) done(b, plain(b, l, pick, dr, env, 5));
  S.join += cpu() - t - zip;
  S.zip += zip;
  S.cycles++;
  const c = cpu() - c0;
  if (T > +a0) S.worst = Math.max(S.worst, c);
  S.most = process.resourceUsage().maxRSS / 1024;
  S.packMB = all.reduce((s, r) => s + r.p.data.length + r.t.part.byteLength + r.t.column.length + r.t.gate.byteLength, 0) / 1e6;
  if (map) for (const k of ["comp", "top", "mesh"]) writeFileSync(`../data/map_${ext}_${T}_${k}.gz`, gzipSync(map[k], { level: 1 }));
  console.log(T, "radars", now.size, "new", fresh.size, "cycle", c.toFixed(0), "ms", JSON.stringify(S, (_, x) => typeof x === "number" ? Math.round(x) : x));
}
writeFileSync(`../data/swath_${ext}_${eng}.gz`, gzipSync(swath, { level: 1 }));
writeFileSync(`../data/replay_${ext}_${eng}.json`, JSON.stringify(S));
