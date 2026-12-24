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
    const f = Math.floor(x);
    const d = x - f;
    const r = d < 0.5 || d === 0.5 && f % 2 === 0 ? f : f + 1;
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
  let kept = null;
  let rest;
  let plain = null;
  const bytes = () => Uint8Array.from(atob(source.wasm), (c) => c.charCodeAt(0));
  const imports = { math: { ...Object.fromEntries(["sin", "cos", "tan", "asin", "acos", "atan", "atan2", "exp", "log", "log2", "log10", "pow", "hypot"].map((n) => [n, Math[n]])), fmod: (a, b) => a % b } };
  const start = () => {
    if (kept) return kept;
    try {
      if (compiled === void 0) compiled = new WebAssembly.Module(bytes());
      if (compiled) return kept = new WebAssembly.Instance(compiled, imports).exports;
    } catch {
      compiled = null;
    }
    return null;
  };
  const inJs = () => {
    if (plain) {
      plain.reset();
      return plain.job;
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
    plain = { job, reset: made.$reset };
    return plain.job;
  };
  const inWasm = (x) => {
    const memory = x.$memory;
    const room = (n) => {
      const at = x.$top.value;
      const end = at + n + PAD;
      if (end > memory.buffer.byteLength)
        try {
          memory.grow(Math.ceil((end - memory.buffer.byteLength) / 65536));
        } catch (e) {
          throw new GaveOut(e);
        }
      x.$top.value = at + n + 15 & ~15;
      return at;
    };
    const raw = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const place = (a) => {
      const at = room(a.byteLength);
      new Uint8Array(memory.buffer, at, a.byteLength).set(raw(a));
      return at;
    };
    const back = (a, at) => raw(a).set(new Uint8Array(memory.buffer, at, a.byteLength));
    const space = (kind, n) => {
      const at = room(n * kind.BYTES_PER_ELEMENT);
      new Uint8Array(memory.buffer, at, n * kind.BYTES_PER_ELEMENT).fill(0);
      return { get array() {
        return new kind(memory.buffer, at, n);
      }, at };
    };
    const job = { hold: (array) => ({ array, at: place(array) }), read: (h) => back(h.array, h.at), room: space };
    for (const [fn, shape] of Object.entries(shapes))
      job[fn] = (...args) => {
        const { arrays, flat } = unpack(name, fn, shape, args);
        const top = x.$top.value;
        try {
          const at = arrays.map((a) => isHeld(a.from) ? a.from.at : place(a.from));
          x.$oops.value = 0;
          const got = x[fn](...flat.map((v) => typeof v === "object" ? at[v.array] : v));
          arrays.forEach((a, i) => {
            if (a.out && !isHeld(a.from)) back(a.from, at[i]);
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
        kept = null;
        if (engine === "wasm") throw e.why;
        return job(inJs());
      } finally {
        x.$top.value = top;
        if (kept && kept.$memory.buffer.byteLength > KEEP) kept = null;
        clearTimeout(rest);
        rest = setTimeout(() => kept = null, REST_MS);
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

// ../../app/src/lib/stormy/kernels/bzip2.ts
var bzip2 = /* @__PURE__ */ program({
  name: "bzip2",
  shapes: { "unpack": { "params": [{ "name": "src", "shape": "list", "num": "u8", "out": false }, { "name": "to", "shape": "list", "num": "u8", "out": true }], "returns": ["i32"] } },
  messages: ["bzip2: unexpected end of data", "bzip2: bad Huffman code", "bzip2: run too long", "bzip2: block overflow", "bzip2: ran out of selectors", "bzip2: randomised blocks are not supported", "bzip2: empty symbol map", "bzip2: bad group count", "bzip2: no selectors", "bzip2: bad selector", "bzip2: bad code length", "bzip2: bad origin pointer", "bzip2: block CRC mismatch (corrupted data)", "bzip2: missing stream header", "bzip2: bad block size", "bzip2: bad block signature"],
  wasm: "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",
  js: ($) => {
    const { i32: $i32, u32: $u32, nearest: $nearest, copysign: $copysign, bits: $bits, fromBits: $fromBits, stop: $stop, fail: $fail } = $;
    const CRC = new Uint32Array(2048);
    let at;
    let limit;
    let n;
    let run;
    let bit;
    let got;
    let odd;
    let turn;
    let busy;
    let lastb;
    let same;
    function reset$() {
      at = 0;
      limit = 0;
      n = 0;
      run = 0;
      bit = 1;
      got = 0;
      odd = false;
      turn = 0;
      busy = 0;
      lastb = -1;
      same = 0;
    }
    reset$();
    function init$() {
      let i = 0, entry$1 = 0;
      for (i = 0; i < 2048; i += 1) {
        entry$1 = entry(i);
        CRC[i] = entry$1;
      }
    }
    function entry(i) {
      let c = 0, to = 0, k = 0;
      c = (i & 255) >>> 0 << 24 >>> 0;
      to = Math.imul((i >> 8) + 1 | 0, 8);
      for (k = 0; k < to; k += 1) {
        c = (c & 2147483648) >>> 0 !== 0 ? (c << 1 >>> 0 ^ 79764919) >>> 0 : c << 1 >>> 0;
      }
      return c;
    }
    function peek(w, w_length, p) {
      let i = 0, s = 0, once = 0;
      i = p >> 5;
      s = p & 31;
      if (!(i >>> 0 < w_length)) throw $stop("place", 43);
      once = i + 1 | 0;
      if (!(once >>> 0 < w_length)) throw $stop("place", 43);
      return (w[i] << (s >>> 0) >>> 0 | w[once] >>> 1 >>> ((31 - s | 0) >>> 0)) >>> 0;
    }
    function bits(w, w_length, k) {
      let peek$1 = 0, v = 0, p = 0, i = 0, s = 0, once = 0, once$1 = 0;
      once$1 = at + k | 0;
      if (once$1 > limit) {
        throw $fail("bzip2: unexpected end of data");
      }
      p = at;
      i = p >> 5;
      s = p & 31;
      if (!(i >>> 0 < w_length)) throw $stop("place", 43);
      once = i + 1 | 0;
      if (!(once >>> 0 < w_length)) throw $stop("place", 43);
      peek$1 = (w[i] << (s >>> 0) >>> 0 | w[once] >>> 1 >>> ((31 - s | 0) >>> 0)) >>> 0;
      v = peek$1 >>> ((32 - k | 0) >>> 0) | 0;
      at = once$1;
      return v;
    }
    function build(lengths, lengths_length, eob, fast, fast_length, lim, lim_length, base, base_length, perm, perm_length) {
      let of$ = null, low = 0, top = 0, s = 0, l = 0, p = 0, code = 0, from = 0, to$1 = 0, len = 0, c = 0, s$1 = 0, len$1 = 0, place = 0, c$1 = 0, from$1 = 0, to$3 = 0, k = 0, still = 0, still$1 = 0, once = false, once$1 = 0;
      if (!(22 >= 0 && 22 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 55);
      of$ = new Int32Array(22);
      low = 32;
      top = 0;
      for (s = 0; s < lengths_length; s += 1) {
        l = lengths[s];
        if (!(l >>> 0 < 22)) throw $stop("place", 60);
        of$[l] = of$[l] + 1 | 0;
        low = Math.min(low, l);
        top = Math.max(top, l);
      }
      lim.fill(-1, 0, lim_length);
      fast.fill(0, 0, fast_length);
      p = 0;
      code = 0;
      if (!(top !== 2147483647)) throw $stop("size", 68);
      from = low;
      to$1 = top + 1 | 0;
      once = from >= to$1;
      if (!(once || from >= 0 && to$1 - 1 < 22)) throw $stop("place", 69);
      if (!(once || from >= 0 && to$1 - 1 < base_length)) throw $stop("place", 70);
      if (!(once || from >= 0 && to$1 - 1 < lim_length)) throw $stop("place", 74);
      for (len = from; len < to$1; len += 1) {
        c = of$[len];
        base[len] = p - code | 0;
        of$[len] = p;
        p = p + c | 0;
        code = code + c | 0;
        lim[len] = code + -1 | 0;
        code = code << 1;
      }
      if (!(0 >>> 0 < lim_length)) throw $stop("place", 77);
      lim[0] = low;
      if (!(21 >>> 0 < lim_length)) throw $stop("place", 78);
      lim[21] = top;
      still$1 = fast_length;
      for (s$1 = 0; s$1 < lengths_length; s$1 += 1) {
        len$1 = lengths[s$1];
        if (!(len$1 >>> 0 < 22)) throw $stop("place", 81);
        place = of$[len$1];
        if (!(place >>> 0 < perm_length)) throw $stop("place", 82);
        perm[place] = s$1 & 65535;
        of$[len$1] = place + 1 | 0;
        if (len$1 <= 10 ? s$1 !== eob : false) {
          if (!(len$1 >>> 0 < base_length)) throw $stop("place", 85);
          c$1 = place - base[len$1] | 0;
          once$1 = 10 - len$1 | 0;
          from$1 = c$1 << once$1;
          to$3 = Math.min(from$1 + (1 << once$1) | 0, 1024);
          still = (Math.imul(s$1, 32) + len$1 | 0) & 65535;
          if (!(from$1 >= to$3 || from$1 >= 0 && to$3 - 1 < still$1)) throw $stop("place", 87);
          for (k = from$1; k < to$3; k += 1) {
            fast[k] = still;
          }
        }
      }
    }
    function slow(x, lim, lim_length, base, base_length, perm, perm_length) {
      let from = 0, to = 0, len = 0, c = 0, once = 0, once$1 = 0;
      if (!(0 >>> 0 < lim_length)) throw $stop("place", 94);
      if (!(21 >>> 0 < lim_length)) throw $stop("place", 94);
      once = lim[21];
      if (!(once !== 2147483647)) throw $stop("size", 94);
      from = lim[0];
      to = once + 1 | 0;
      for (len = from; len < to; len += 1) {
        c = x >>> ((32 - len | 0) >>> 0) | 0;
        if (!(len >>> 0 < lim_length)) throw $stop("place", 96);
        if (c <= lim[len]) {
          if (!(len >>> 0 < base_length)) throw $stop("place", 96);
          once$1 = c + base[len] | 0;
          if (!(once$1 >>> 0 < perm_length)) throw $stop("place", 96);
          return Math.imul(perm[once$1], 32) + len | 0;
        }
      }
      return 0;
    }
    function codes(w, w_length, eob, fast, fast_length, lim, lim_length, base, base_length, perm, perm_length, syms, syms_length) {
      let p = 0, k = 0, peek$1 = 0, x = 0, e = 0, slow$1 = 0, p$1 = 0, i = 0, s = 0, once = 0, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = 0, once$5 = 0, once$6 = 0, still = null, still$1 = null, still$2 = null;
      p = at;
      k = 0;
      still = lim;
      still$1 = base;
      still$2 = perm;
      L0: for (; ; ) {
        if (k >= 50) {
          break L0;
        }
        p$1 = p;
        i = p$1 >> 5;
        s = p$1 & 31;
        if (!(i >>> 0 < w_length)) throw $stop("place", 43);
        once = i + 1 | 0;
        if (!(once >>> 0 < w_length)) throw $stop("place", 43);
        peek$1 = (w[i] << (s >>> 0) >>> 0 | w[once] >>> 1 >>> ((31 - s | 0) >>> 0)) >>> 0;
        x = peek$1;
        once$1 = x >>> 22 | 0;
        if (!(once$1 >>> 0 < fast_length)) throw $stop("place", 107);
        e = fast[once$1];
        if (e === 0) {
          slow$1 = slow(x, still, lim_length, still$1, base_length, still$2, perm_length);
          e = slow$1;
          if (e === 0) {
            odd = true;
            break L0;
          }
          p = p + (e & 31) | 0;
          if (!(k >>> 0 < syms_length)) throw $stop("place", 115);
          once$2 = e >> 5;
          syms[k] = once$2 & 65535;
          k = k + 1 | 0;
          if (once$2 === eob) {
            break L0;
          }
        } else {
          once$3 = e & 31;
          p = p + once$3 | 0;
          if (!(k >>> 0 < syms_length)) throw $stop("place", 121);
          syms[k] = e >> 5 & 65535;
          k = k + 1 | 0;
          if (k <= 48) {
            x = x << (once$3 >>> 0) >>> 0;
            once$4 = x >>> 22 | 0;
            if (!(once$4 >>> 0 < fast_length)) throw $stop("place", 125);
            e = fast[once$4];
            if (e !== 0) {
              once$5 = e & 31;
              p = p + once$5 | 0;
              if (!(k >>> 0 < syms_length)) throw $stop("place", 128);
              syms[k] = e >> 5 & 65535;
              x = x << (once$5 >>> 0) >>> 0;
              once$6 = x >>> 22 | 0;
              if (!(once$6 >>> 0 < fast_length)) throw $stop("place", 130);
              e = fast[once$6];
              k = k + 1 | 0;
              if (e !== 0) {
                p = p + (e & 31) | 0;
                if (!(k >>> 0 < syms_length)) throw $stop("place", 134);
                syms[k] = e >> 5 & 65535;
                k = k + 1 | 0;
              }
            }
          }
        }
      }
      got = k;
      at = p;
    }
    function careful(w, w_length, count, selectors, selectors_length, eob, size, lims, lims_length, bases, bases_length, perms, perms_length) {
      let many = 0, r = 0, b = 0, s = 0, g = 0, from = 0, to$1 = 0, lim_size = 0, base_size = 0, from$2 = 0, to$3 = 0, perm_size = 0, k = 0, len = 0, bits$1 = 0, code = 0, bits$2 = 0, sym = 0, still = false, still$1 = false, once = 0, once$1 = 0, once$2 = 0, still$2 = null, still$3 = 0, still$4 = null, once$3 = false;
      many = 0;
      r = 0;
      b = 1;
      still$4 = w;
      still$2 = w;
      for (s = 0; s < count; s += 1) {
        if (!(s >>> 0 < selectors_length)) throw $stop("place", 147);
        g = selectors[s];
        from = Math.imul(g, 22);
        once = g + 1 | 0;
        to$1 = Math.imul(once, 22);
        if (!(once$3 = from >>> 0 <= to$1 >>> 0)) throw $stop("place", 148);
        if (!(to$1 >>> 0 <= lims_length >>> 0)) throw $stop("place", 148);
        lim_size = to$1 - from | 0;
        if (!once$3) throw $stop("place", 149);
        if (!(to$1 >>> 0 <= bases_length >>> 0)) throw $stop("place", 149);
        base_size = lim_size;
        from$2 = Math.imul(g, 258);
        to$3 = Math.imul(once, 258);
        if (!(from$2 >>> 0 <= to$3 >>> 0)) throw $stop("place", 150);
        if (!(to$3 >>> 0 <= perms_length >>> 0)) throw $stop("place", 150);
        perm_size = to$3 - from$2 | 0;
        still$1 = 0 >>> 0 < lim_size;
        still = 21 >>> 0 < lim_size;
        if (!still$1) throw $stop("place", 152);
        still$3 = from + 21 | 0;
        for (k = 0; k < 50; k += 1) {
          len = lims[from];
          bits$1 = bits(still$4, w_length, len);
          code = bits$1;
          L4: for (; ; ) {
            if (!(len >>> 0 < lim_size)) throw $stop("place", 154);
            if (code <= lims[from + len | 0]) {
              break L4;
            }
            bits$2 = bits(still$2, w_length, 1);
            code = code << 1 | bits$2;
            len = len + 1 | 0;
            if (!still) throw $stop("place", 157);
            if (len > lims[still$3]) {
              throw $fail("bzip2: bad Huffman code");
            }
          }
          if (!(len >>> 0 < base_size)) throw $stop("place", 159);
          once$1 = code + bases[from + len | 0] | 0;
          if (!(once$1 >>> 0 < perm_size)) throw $stop("place", 159);
          sym = perms[from$2 + once$1 | 0];
          if (sym <= 1) {
            r = r + Math.imul(sym + 1 | 0, b) | 0;
            if (r > size) {
              throw $fail("bzip2: run too long");
            }
            b = b << 1;
          } else {
            once$2 = many + r | 0;
            if (once$2 > size) {
              throw $fail("bzip2: block overflow");
            }
            many = once$2;
            r = 0;
            b = 1;
            if (sym === eob) {
              return;
            }
            if (many >= size) {
              throw $fail("bzip2: block overflow");
            }
            many = many + 1 | 0;
          }
        }
      }
      throw $fail("bzip2: ran out of selectors");
    }
    function moves(syms, syms_length, eob, size, front, front_length, count, count_length, last, last_length) {
      let m = 0, r = 0, b = 0, done = false, to = 0, k = 0, s = 0, more = 0, v = 0, j = 0, i = 0, front$1 = 0, still = 0, still$1 = false, still$2 = 0, once = 0, k$ = 0;
      m = n;
      r = run;
      b = bit;
      done = false;
      to = got;
      still$1 = 0 >>> 0 < front_length;
      still$2 = last_length;
      L0: for (k = 0; k < to; k += 1) {
        if (!(k >>> 0 < syms_length)) throw $stop("place", 185);
        s = syms[k];
        if (s <= 1) {
          more = Math.imul(s + 1 | 0, b);
          r = r + more | 0;
          if (r > size ? true : (m + more | 0) > size) {
            odd = true;
            break L0;
          }
          if (!still$1) throw $stop("place", 193);
          v = front[0];
          b = b << 1;
          if (!(v >>> 0 < count_length)) throw $stop("place", 195);
          count[v] = count[v] + more | 0;
          still = v & 255;
          once = m;
          if (!(0 >= more || once >= 0 && once + more - 1 < still$2)) throw $stop("place", 196);
          for (j = 0; j < more; j += 1) {
            last[m + j | 0] = still;
          }
          m = m + more | 0;
        } else {
          r = 0;
          b = 1;
          if (s === eob) {
            done = true;
            break L0;
          }
          if (m >= size) {
            odd = true;
            break L0;
          }
          i = s + -1 | 0;
          if (!(i >>> 0 < front_length)) throw $stop("place", 210);
          k$ = i;
          front$1 = front[k$];
          if (k$ - 0 > 24) front.copyWithin(0 + 1, 0, k$);
          else for (; k$ > 0; k$--) front[k$] = front[k$ - 1];
          front[0] = front$1;
          if (!(front$1 >>> 0 < count_length)) throw $stop("place", 211);
          count[front$1] = count[front$1] + 1 | 0;
          if (!(m >>> 0 < last_length)) throw $stop("place", 212);
          last[m] = front$1 & 255;
          m = m + 1 | 0;
        }
      }
      n = m;
      run = r;
      bit = b;
      return done;
    }
    function links(last, last_length, count, count_length, tt, tt_length) {
      let sum = 0, i = 0, c = 0, i$1 = 0, b = 0, j = 0;
      sum = 0;
      if (!(255 < count_length)) throw $stop("place", 225);
      for (i = 0; i < 256; i += 1) {
        c = count[i];
        count[i] = sum;
        sum = sum + c | 0;
      }
      for (i$1 = 0; i$1 < last_length; i$1 += 1) {
        b = last[i$1];
        if (!(b >>> 0 < count_length)) throw $stop("place", 231);
        j = count[b];
        count[b] = j + 1 | 0;
        if (!(j >>> 0 < tt_length)) throw $stop("place", 233);
        tt[j] = (i$1 >>> 0 << 8 >>> 0 | b >>> 0) >>> 0;
      }
    }
    function change(k, p, here, size, origin, step, many, who, who_length, from, from_length, len, len_length, next, next_length) {
      let s = 0, either = 0, j = 0, at_ = 0, id = 0, once = false, once$1 = false;
      once = k >>> 0 < who_length;
      if (!once) throw $stop("place", 244);
      s = who[k];
      if (s >= 0) {
        if (!(s >>> 0 < len_length)) throw $stop("place", 246);
        if (!(s >>> 0 < from_length)) throw $stop("place", 246);
        len[s] = here - from[s] | 0;
        if (!(s >>> 0 < next_length)) throw $stop("place", 247);
        if (p === origin) {
          either = many;
        } else {
          if (!(step !== 0)) throw $stop("zero", 247);
          either = p / step | 0;
        }
        next[s] = either;
      }
      L0: for (; ; ) {
        if (turn > many) {
          break L0;
        }
        j = turn;
        turn = turn + 1 | 0;
        once$1 = j === 0;
        at_ = once$1 ? origin : Math.imul(j + -1 | 0, step);
        if (!(j > 0 ? at_ === origin : false)) {
          id = once$1 ? many : j + -1 | 0;
          if (!once) throw $stop("place", 255);
          who[k] = id;
          if (!(id >>> 0 < from_length)) throw $stop("place", 256);
          from[id] = here;
          return at_;
        }
      }
      who[k] = -1;
      busy = busy + -1 | 0;
      return size;
    }
    function walk(tt, tt_length, origin, step, many, buf, buf_length, from, from_length, len, len_length, next, next_length) {
      let size = 0, j = 0, who = null, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, p0 = 0, p1 = 0, p2 = 0, p3 = 0, p4 = 0, p5 = 0, i = 0, e0 = 0, e1 = 0, e2 = 0, e3 = 0, e4 = 0, e5 = 0, change$1 = 0, change$2 = 0, change$3 = 0, change$4 = 0, change$5 = 0, change$6 = 0, once = 0, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = 0, once$5 = 0, still = null, still$1 = null, still$2 = null, still$3 = null;
      size = tt_length + -1 | 0;
      for (j = 0; j < many; j += 1) {
        once = Math.imul(j, step);
        if (!(once >>> 0 < tt_length)) throw $stop("place", 268);
        tt[once] = (tt[once] | 2147483648) >>> 0;
      }
      if (!(origin >>> 0 < tt_length)) throw $stop("place", 269);
      tt[origin] = (tt[origin] | 2147483648) >>> 0;
      if (!(size >>> 0 < tt_length)) throw $stop("place", 270);
      tt[size] = size >>> 0 << 8 >>> 0;
      turn = 0;
      busy = 6;
      if (!(6 >= 0 && 6 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 273);
      who = new Int32Array(6);
      who.fill(-1, 0, 6);
      b1 = size + 1 | 0;
      b2 = Math.imul(b1, 2);
      b3 = Math.imul(b1, 3);
      b4 = Math.imul(b1, 4);
      b5 = Math.imul(b1, 5);
      p0 = origin;
      p1 = origin;
      p2 = origin;
      p3 = origin;
      p4 = origin;
      p5 = origin;
      i = 0;
      still = who;
      still$1 = from;
      still$2 = len;
      still$3 = next;
      L2: for (; ; ) {
        if (!(p0 >>> 0 < tt_length)) throw $stop("place", 288);
        e0 = tt[p0];
        if (!(p1 >>> 0 < tt_length)) throw $stop("place", 289);
        e1 = tt[p1];
        if (!(p2 >>> 0 < tt_length)) throw $stop("place", 290);
        e2 = tt[p2];
        if (!(p3 >>> 0 < tt_length)) throw $stop("place", 291);
        e3 = tt[p3];
        if (!(p4 >>> 0 < tt_length)) throw $stop("place", 292);
        e4 = tt[p4];
        if (!(p5 >>> 0 < tt_length)) throw $stop("place", 293);
        e5 = tt[p5];
        if ((((((e0 | e1) >>> 0 | e2) >>> 0 | e3) >>> 0 | e4) >>> 0 | e5) >>> 0 >= 2147483648) {
          if (e0 >= 2147483648) {
            change$1 = change(0, p0, i, size, origin, step, many, still, 6, still$1, from_length, still$2, len_length, still$3, next_length);
            p0 = change$1;
            if (!(p0 >>> 0 < tt_length)) throw $stop("place", 297);
            e0 = tt[p0];
          }
          if (e1 >= 2147483648) {
            change$2 = change(1, p1, b1 + i | 0, size, origin, step, many, still, 6, still$1, from_length, still$2, len_length, still$3, next_length);
            p1 = change$2;
            if (!(p1 >>> 0 < tt_length)) throw $stop("place", 301);
            e1 = tt[p1];
          }
          if (e2 >= 2147483648) {
            change$3 = change(2, p2, b2 + i | 0, size, origin, step, many, still, 6, still$1, from_length, still$2, len_length, still$3, next_length);
            p2 = change$3;
            if (!(p2 >>> 0 < tt_length)) throw $stop("place", 305);
            e2 = tt[p2];
          }
          if (e3 >= 2147483648) {
            change$4 = change(3, p3, b3 + i | 0, size, origin, step, many, still, 6, still$1, from_length, still$2, len_length, still$3, next_length);
            p3 = change$4;
            if (!(p3 >>> 0 < tt_length)) throw $stop("place", 309);
            e3 = tt[p3];
          }
          if (e4 >= 2147483648) {
            change$5 = change(4, p4, b4 + i | 0, size, origin, step, many, still, 6, still$1, from_length, still$2, len_length, still$3, next_length);
            p4 = change$5;
            if (!(p4 >>> 0 < tt_length)) throw $stop("place", 313);
            e4 = tt[p4];
          }
          if (e5 >= 2147483648) {
            change$6 = change(5, p5, b5 + i | 0, size, origin, step, many, still, 6, still$1, from_length, still$2, len_length, still$3, next_length);
            p5 = change$6;
            if (!(p5 >>> 0 < tt_length)) throw $stop("place", 317);
            e5 = tt[p5];
          }
          if (busy === 0) {
            return;
          }
        }
        if (!(i >>> 0 < buf_length)) throw $stop("place", 321);
        buf[i] = (e0 | 0) & 255;
        once$1 = b1 + i | 0;
        if (!(once$1 >>> 0 < buf_length)) throw $stop("place", 322);
        buf[once$1] = (e1 | 0) & 255;
        once$2 = b2 + i | 0;
        if (!(once$2 >>> 0 < buf_length)) throw $stop("place", 323);
        buf[once$2] = (e2 | 0) & 255;
        once$3 = b3 + i | 0;
        if (!(once$3 >>> 0 < buf_length)) throw $stop("place", 324);
        buf[once$3] = (e3 | 0) & 255;
        once$4 = b4 + i | 0;
        if (!(once$4 >>> 0 < buf_length)) throw $stop("place", 325);
        buf[once$4] = (e4 | 0) & 255;
        once$5 = b5 + i | 0;
        if (!(once$5 >>> 0 < buf_length)) throw $stop("place", 326);
        buf[once$5] = (e5 | 0) & 255;
        p0 = (e0 >>> 8 | 0) & 8388607;
        p1 = (e1 >>> 8 | 0) & 8388607;
        p2 = (e2 >>> 8 | 0) & 8388607;
        p3 = (e3 >>> 8 | 0) & 8388607;
        p4 = (e4 >>> 8 | 0) & 8388607;
        p5 = (e5 >>> 8 | 0) & 8388607;
        i = i + 1 | 0;
      }
    }
    function expand(part, part_length, to, to_length, start) {
      let w = 0, last = 0, s = 0, i = 0, b = 0, v = 0, from = 0, once = 0;
      w = start;
      last = lastb;
      s = same;
      for (i = 0; i < part_length; i += 1) {
        b = part[i];
        if (s === 4) {
          once = w + b | 0;
          if (once > to_length) {
            return -1;
          }
          v = last & 255;
          from = w;
          if (!(from >>> 0 <= once >>> 0)) throw $stop("place", 350);
          if (!(once >>> 0 <= to_length >>> 0)) throw $stop("place", 350);
          to.fill(v, from, from + (once - from | 0) | 0);
          w = once;
          s = 0;
          last = -1;
        } else {
          if (w >= to_length) {
            return -1;
          }
          if (!(w >>> 0 < to_length)) throw $stop("place", 357);
          to[w] = b & 255;
          w = w + 1 | 0;
          s = b === last ? s + 1 | 0 : 1;
          last = b;
        }
      }
      lastb = last;
      same = s;
      return w;
    }
    function crc(a, a_length) {
      let c = 0, whole = 0, i = 0, i$1 = 0, once = false;
      c = 4294967295;
      whole = a_length & -8;
      once = 0 >= whole;
      if (!(once || 0 + (0 + Math.floor((whole - 1 - 0) * 0.125) * 8) < a_length)) throw $stop("place", 371);
      if (!(once || 1 + (0 + Math.floor((whole - 1 - 0) * 0.125) * 8) < a_length)) throw $stop("place", 371);
      if (!(once || 2 + (0 + Math.floor((whole - 1 - 0) * 0.125) * 8) < a_length)) throw $stop("place", 371);
      if (!(once || 3 + (0 + Math.floor((whole - 1 - 0) * 0.125) * 8) < a_length)) throw $stop("place", 371);
      if (!(once || 4 + (0 + Math.floor((whole - 1 - 0) * 0.125) * 8) < a_length)) throw $stop("place", 371);
      if (!(once || 5 + (0 + Math.floor((whole - 1 - 0) * 0.125) * 8) < a_length)) throw $stop("place", 371);
      if (!(once || 6 + (0 + Math.floor((whole - 1 - 0) * 0.125) * 8) < a_length)) throw $stop("place", 371);
      if (!(once || 7 + (0 + Math.floor((whole - 1 - 0) * 0.125) * 8) < a_length)) throw $stop("place", 371);
      for (i = 0; i < whole; i += 8) {
        c = (((((((CRC[((c >>> 24 | 0) ^ a[i]) + 1792 | 0] ^ CRC[(((c >>> 16 & 255) >>> 0 | 0) ^ a[i + 1 | 0]) + 1536 | 0]) >>> 0 ^ CRC[(((c >>> 8 & 255) >>> 0 | 0) ^ a[i + 2 | 0]) + 1280 | 0]) >>> 0 ^ CRC[(((c & 255) >>> 0 | 0) ^ a[i + 3 | 0]) + 1024 | 0]) >>> 0 ^ CRC[a[i + 4 | 0] + 768 | 0]) >>> 0 ^ CRC[a[i + 5 | 0] + 512 | 0]) >>> 0 ^ CRC[a[i + 6 | 0] + 256 | 0]) >>> 0 ^ CRC[a[i + 7 | 0]]) >>> 0;
      }
      if (!(whole >= a_length || whole >= 0)) throw $stop("place", 373);
      for (i$1 = whole; i$1 < a_length; i$1 += 1) {
        c = (c << 8 >>> 0 ^ CRC[(c >>> 24 | 0) ^ a[i$1]]) >>> 0;
      }
      return (c ^ 4294967295) >>> 0;
    }
    function undo(last, last_length, count, count_length, origin, to, to_length, start) {
      let tt_size = 0, tt = null, many = 0, either = 0, step = 0, buf_size = 0, buf = null, from = null, len = null, next = null, left = 0, s = 0, w = 0, k = 0, from$1 = 0, to$1 = 0, expand$1 = 0, still = null;
      tt_size = last_length + 1 | 0;
      if (!(tt_size >= 0 && tt_size * Uint32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 380);
      tt = new Uint32Array(tt_size);
      links(last, last_length, count, count_length, tt, tt_size);
      many = Math.min(64, last_length / 128 | 0);
      if (many > 0) {
        if (!(many !== 0)) throw $stop("zero", 383);
        either = last_length / many | 0;
      } else {
        either = 1;
      }
      step = either;
      buf_size = Math.imul(tt_size, 6);
      if (!(buf_size >= 0 && buf_size * Uint8Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 384);
      buf = new Uint8Array(buf_size);
      if (!(65 >= 0 && 65 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 385);
      from = new Int32Array(65);
      if (!(65 >= 0 && 65 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 386);
      len = new Int32Array(65);
      if (!(65 >= 0 && 65 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 387);
      next = new Int32Array(65);
      walk(tt, tt_size, origin, step, many, buf, buf_size, from, 65, len, 65, next, 65);
      lastb = -1;
      same = 0;
      left = last_length;
      s = many;
      w = start;
      still = to;
      L0: for (; ; ) {
        if (left <= 0) {
          break L0;
        }
        if (!(s >>> 0 < 65)) throw $stop("place", 395);
        k = Math.min(left, len[s]);
        from$1 = from[s];
        to$1 = from$1 + k | 0;
        if (!(from$1 >>> 0 <= to$1 >>> 0)) throw $stop("place", 396);
        if (!(to$1 >>> 0 <= buf_size >>> 0)) throw $stop("place", 396);
        expand$1 = expand(buf.subarray(from$1), to$1 - from$1 | 0, still, to_length, w);
        w = expand$1;
        if (w < 0) {
          return -1;
        }
        left = left - k | 0;
        s = next[s];
      }
      return w;
    }
    function block(w, w_length, size, last, last_length, to, to_length, start) {
      let bits$1 = 0, bits$2 = 0, expected = 0, bits$3 = 0, bits$4 = 0, bits$5 = 0, front = null, total = 0, i = 0, bits$6 = 0, j = 0, eob = 0, bits$7 = 0, bits$8 = 0, selectors = null, order = null, i$1 = 0, i$2 = 0, j$1 = 0, bits$9 = 0, v = 0, to$2 = 0, k = 0, lengths = null, fast = null, lim = null, base = null, perm = null, g = 0, bits$10 = 0, len = 0, to$4 = 0, s = 0, bits$11 = 0, bits$12 = 0, from = 0, to$6 = 0, from$1 = 0, to$7 = 0, from$3 = 0, to$9 = 0, count = null, syms = null, here = 0, done = false, i$3 = 0, g$1 = 0, from$4 = 0, to$11 = 0, from$5 = 0, to$12 = 0, from$7 = 0, to$14 = 0, moves$1 = false, to$15 = 0, undo$1 = 0, crc$1 = 0, still = 0, still$1 = 0, still$2 = false, still$3 = false, once = 0, once$1 = 0, once$2 = 0, once$3 = 0, still$5 = null, still$6 = null, still$7 = null, still$8 = null, still$9 = null, still$10 = null, still$11 = null, still$12 = null, still$13 = null, still$14 = null, once$4 = false, once$5 = false, once$6 = 0, once$7 = false, once$8 = false, once$9 = 0;
      bits$1 = bits(w, w_length, 16);
      bits$2 = bits(w, w_length, 16);
      expected = (bits$1 >>> 0 << 16 >>> 0 | bits$2 >>> 0) >>> 0;
      bits$3 = bits(w, w_length, 1);
      if (bits$3 !== 0) {
        throw $fail("bzip2: randomised blocks are not supported");
      }
      bits$4 = bits(w, w_length, 24);
      bits$5 = bits(w, w_length, 16);
      if (!(256 >= 0 && 256 * Uint8Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 410);
      front = new Uint8Array(256);
      total = 0;
      still$5 = w;
      for (i = 0; i < 16; i += 1) {
        if ((bits$5 & 32768 >> i) !== 0) {
          bits$6 = bits(still$5, w_length, 16);
          still = Math.imul(i, 16);
          for (j = 0; j < 16; j += 1) {
            if ((bits$6 & 32768 >> j) !== 0) {
              if (!(total >>> 0 < 256)) throw $stop("place", 417);
              front[total] = (still + j | 0) & 255;
              total = total + 1 | 0;
            }
          }
        }
      }
      if (total === 0) {
        throw $fail("bzip2: empty symbol map");
      }
      eob = total + 1 | 0;
      bits$7 = bits(w, w_length, 3);
      if (bits$7 < 2 ? true : bits$7 > 6) {
        throw $fail("bzip2: bad group count");
      }
      bits$8 = bits(w, w_length, 15);
      if (bits$8 === 0) {
        throw $fail("bzip2: no selectors");
      }
      if (!(bits$8 >= 0 && bits$8 * Uint8Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 428);
      selectors = new Uint8Array(bits$8);
      if (!(6 >= 0 && 6 * Uint8Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 429);
      order = new Uint8Array(6);
      for (i$1 = 0; i$1 < 6; i$1 += 1) {
        order[i$1] = i$1 & 255;
      }
      still$6 = w;
      for (i$2 = 0; i$2 < bits$8; i$2 += 1) {
        j$1 = 0;
        L8: for (; ; ) {
          bits$9 = bits(still$6, w_length, 1);
          if (bits$9 === 0) {
            break L8;
          }
          j$1 = j$1 + 1 | 0;
          if (j$1 >= bits$7) {
            throw $fail("bzip2: bad selector");
          }
        }
        if (!(j$1 >>> 0 < 6)) throw $stop("place", 437);
        v = order[j$1];
        to$2 = j$1;
        still$1 = j$1 + -1 | 0;
        for (k = 0; k < to$2; k += 1) {
          once = j$1 - k | 0;
          if (!(once >>> 0 < 6)) throw $stop("place", 438);
          once$1 = still$1 - k | 0;
          if (!(once$1 >>> 0 < 6)) throw $stop("place", 438);
          order[once] = order[once$1];
        }
        order[0] = v;
        selectors[i$2] = v;
      }
      if (!(258 >= 0 && 258 * Uint8Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 442);
      lengths = new Uint8Array(258);
      if (!(6144 >= 0 && 6144 * Uint16Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 443);
      fast = new Uint16Array(6144);
      if (!(132 >= 0 && 132 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 444);
      lim = new Int32Array(132);
      if (!(132 >= 0 && 132 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 445);
      base = new Int32Array(132);
      if (!(1548 >= 0 && 1548 * Uint16Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 446);
      perm = new Uint16Array(1548);
      still$2 = eob !== 2147483647;
      to$4 = eob + 1 | 0;
      still$3 = to$4 >>> 0 <= 258;
      still$8 = w;
      still$7 = w;
      still$9 = lengths;
      for (g = 0; g < bits$7; g += 1) {
        bits$10 = bits(still$8, w_length, 5);
        len = bits$10;
        if (!still$2) throw $stop("size", 449);
        for (s = 0; s < to$4; s += 1) {
          L16: for (; ; ) {
            if (len < 1 ? true : len > 20) {
              throw $fail("bzip2: bad code length");
            }
            bits$11 = bits(still$7, w_length, 1);
            if (bits$11 === 0) {
              break L16;
            }
            bits$12 = bits(still$7, w_length, 1);
            len = len + (bits$12 !== 0 ? -1 : 1) | 0;
          }
          if (!(s >>> 0 < 258)) throw $stop("place", 455);
          lengths[s] = len & 255;
        }
        if (!still$3) throw $stop("place", 457);
        from = Math.imul(g, 1024);
        once$2 = g + 1 | 0;
        to$6 = Math.imul(once$2, 1024);
        if (!(from >>> 0 <= to$6 >>> 0)) throw $stop("place", 457);
        if (!(to$6 >>> 0 <= 6144)) throw $stop("place", 457);
        from$1 = Math.imul(g, 22);
        to$7 = Math.imul(once$2, 22);
        if (!(once$4 = from$1 >>> 0 <= to$7 >>> 0)) throw $stop("place", 457);
        if (!(once$5 = to$7 >>> 0 <= 132)) throw $stop("place", 457);
        if (!once$4) throw $stop("place", 457);
        if (!once$5) throw $stop("place", 457);
        from$3 = Math.imul(g, 258);
        to$9 = Math.imul(once$2, 258);
        if (!(from$3 >>> 0 <= to$9 >>> 0)) throw $stop("place", 457);
        if (!(to$9 >>> 0 <= 1548)) throw $stop("place", 457);
        build(still$9, to$4, eob, fast.subarray(from), to$6 - from | 0, lim.subarray(from$1), once$6 = to$7 - from$1 | 0, base.subarray(from$1), once$6, perm.subarray(from$3), to$9 - from$3 | 0);
      }
      if (!(256 >= 0 && 256 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 459);
      count = new Int32Array(256);
      if (!(52 >= 0 && 52 * Uint16Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 460);
      syms = new Uint16Array(52);
      here = at;
      n = 0;
      run = 0;
      bit = 1;
      odd = false;
      done = false;
      still$10 = w;
      still$11 = syms;
      still$12 = front;
      still$13 = count;
      still$14 = last;
      L18: for (i$3 = 0; i$3 < bits$8; i$3 += 1) {
        g$1 = selectors[i$3];
        from$4 = Math.imul(g$1, 1024);
        once$3 = g$1 + 1 | 0;
        to$11 = Math.imul(once$3, 1024);
        if (!(from$4 >>> 0 <= to$11 >>> 0)) throw $stop("place", 469);
        if (!(to$11 >>> 0 <= 6144)) throw $stop("place", 469);
        from$5 = Math.imul(g$1, 22);
        to$12 = Math.imul(once$3, 22);
        if (!(once$7 = from$5 >>> 0 <= to$12 >>> 0)) throw $stop("place", 469);
        if (!(once$8 = to$12 >>> 0 <= 132)) throw $stop("place", 469);
        if (!once$7) throw $stop("place", 469);
        if (!once$8) throw $stop("place", 469);
        from$7 = Math.imul(g$1, 258);
        to$14 = Math.imul(once$3, 258);
        if (!(from$7 >>> 0 <= to$14 >>> 0)) throw $stop("place", 469);
        if (!(to$14 >>> 0 <= 1548)) throw $stop("place", 469);
        codes(still$10, w_length, eob, fast.subarray(from$4), to$11 - from$4 | 0, lim.subarray(from$5), once$9 = to$12 - from$5 | 0, base.subarray(from$5), once$9, perm.subarray(from$7), to$14 - from$7 | 0, still$11, 52);
        if (odd ? true : at > limit) {
          break L18;
        }
        moves$1 = moves(still$11, 52, eob, size, still$12, 256, still$13, 256, still$14, last_length);
        done = moves$1;
        if (done ? true : odd) {
          break L18;
        }
      }
      if (!done) {
        at = here;
        careful(w, w_length, bits$8, selectors, bits$8, eob, size, lim, 132, base, 132, perm, 1548);
      }
      if (bits$4 >= n) {
        throw $fail("bzip2: bad origin pointer");
      }
      to$15 = n;
      if (!(to$15 >>> 0 <= last_length >>> 0)) throw $stop("place", 479);
      undo$1 = undo(last, to$15, count, 256, bits$4, to, to_length, start);
      if (undo$1 < 0) {
        return -1;
      }
      if (!(start >>> 0 <= undo$1 >>> 0)) throw $stop("place", 481);
      if (!(undo$1 >>> 0 <= to_length >>> 0)) throw $stop("place", 481);
      crc$1 = crc(to.subarray(start), undo$1 - start | 0);
      if (crc$1 !== expected) {
        throw $fail("bzip2: block CRC mismatch (corrupted data)");
      }
      return undo$1;
    }
    function unpack2(src, src_length, to, to_length) {
      let w_size = 0, w = null, i = 0, from = 0, i$1 = 0, last = null, streams = 0, end = 0, bits$1 = 0, bits$2 = 0, bits$3 = 0, either = false, bits$4 = 0, level = 0, bits$5 = 0, bits$6 = 0, block$1 = 0, bits$7 = 0, bits$8 = 0, still = 0, once = 0, once$1 = false, once$2 = 0, once$3 = 0, still$1 = null, still$2 = null, still$3 = null, still$4 = null;
      once = src_length / 4 | 0;
      w_size = once + 48 | 0;
      if (!(w_size >= 0 && w_size * Uint32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 488);
      w = new Uint32Array(w_size);
      once$1 = 0 >= once;
      if (!(once$1 || once - 1 < w_size)) throw $stop("place", 489);
      if (!(once$1 || 0 + once * 4 - 4 < src_length)) throw $stop("place", 489);
      if (!(once$1 || 1 + once * 4 - 4 < src_length)) throw $stop("place", 489);
      if (!(once$1 || 2 + once * 4 - 4 < src_length)) throw $stop("place", 489);
      if (!(once$1 || 3 + once * 4 - 4 < src_length)) throw $stop("place", 489);
      for (i = 0; i < once; i++) {
        once$2 = Math.imul(i, 4);
        w[i] = (((src[once$2] >>> 0 << 24 >>> 0 | src[once$2 + 1 | 0] >>> 0 << 16 >>> 0) >>> 0 | src[once$2 + 2 | 0] >>> 0 << 8 >>> 0) >>> 0 | src[once$2 + 3 | 0] >>> 0) >>> 0;
      }
      from = Math.imul(once, 4);
      if (!(from >= src_length || from >= 0)) throw $stop("place", 490);
      for (i$1 = from; i$1 < src_length; i$1 += 1) {
        once$3 = i$1 >> 2;
        if (!(once$3 >>> 0 < w_size)) throw $stop("place", 490);
        w[once$3] = (w[once$3] | src[i$1] >>> 0 << ((24 - Math.imul(i$1 & 3, 8) | 0) >>> 0) >>> 0) >>> 0;
      }
      limit = Math.imul(src_length, 8);
      if (!(9e5 >= 0 && 9e5 * Uint8Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 492);
      last = new Uint8Array(9e5);
      streams = 0;
      end = 0;
      still$4 = w;
      still$1 = w;
      still$2 = last;
      still$3 = to;
      L3: for (; ; ) {
        if (at >= limit) {
          break L3;
        }
        bits$1 = bits(still$4, w_size, 8);
        if (bits$1 !== 66) {
          if (streams > 0) {
            break L3;
          }
          throw $fail("bzip2: missing stream header");
        }
        bits$2 = bits(still$4, w_size, 8);
        if (bits$2 !== 90) {
          either = true;
        } else {
          bits$3 = bits(still$4, w_size, 8);
          either = bits$3 !== 104;
        }
        if (either) {
          throw $fail("bzip2: missing stream header");
        }
        bits$4 = bits(still$4, w_size, 8);
        level = bits$4 + -48 | 0;
        if (level < 1 ? true : level > 9) {
          throw $fail("bzip2: bad block size");
        }
        still = Math.imul(level, 1e5);
        L5: for (; ; ) {
          bits$5 = bits(still$1, w_size, 24);
          bits$6 = bits(still$1, w_size, 24);
          if (bits$5 === 3227993 ? bits$6 === 2511705 : false) {
            block$1 = block(still$1, w_size, still, still$2, 9e5, still$3, to_length, end);
            end = block$1;
            if (end < 0) {
              return -1;
            }
          } else {
            if (bits$5 === 1536581 ? bits$6 === 3690640 : false) {
              bits$7 = bits(still$1, w_size, 16);
              bits$8 = bits(still$1, w_size, 16);
              at = (at + 7 | 0) & -8;
              break L5;
            } else {
              throw $fail("bzip2: bad block signature");
            }
          }
        }
        streams = streams + 1 | 0;
      }
      return end;
    }
    init$();
    return { $reset: reset$, unpack: unpack2 };
  }
});

// ../../app/src/lib/pro/nexrad/bzip2.ts
var ROOM = 13e5;
var MOST_HINTED = 4e6;
function bunzip2(data, sizeHint = data.length * 6, most = Infinity) {
  for (let size = Math.min(most, Math.max(ROOM, Math.min(sizeHint, MOST_HINTED))); ; size = Math.min(most, size * 4)) {
    const out = bzip2.run((stormy) => {
      const to = stormy.room(Uint8Array, size);
      const used = stormy.unpack(data, to);
      return used < 0 ? null : to.array.slice(0, used);
    });
    if (out) return out;
    if (size >= most) throw new Error("bzip2: unpacks to too much");
  }
}

// ../../app/src/lib/pro/nexrad/level3.ts
var L3_CODES = [94, 99, 134, 135, 153, 154, 159, 161, 163, 165, 177];
var GATE_KM = { 94: 1, 134: 1, 135: 1, 99: 0.25, 153: 0.25, 154: 0.25, 159: 0.25, 161: 0.25, 163: 0.25, 165: 0.25, 177: 0.25 };
var MS_TO_KT = 1.943844;
var MAX_SIZE_HINT = 16 << 20;
function float16(v) {
  const frac = v & 1023;
  const exp = v >> 10 & 31;
  const value = exp ? 2 ** (exp - 16) * (1 + frac / 1024) : frac / 512;
  return v & 32768 ? -value : value;
}
function float32(hi, lo) {
  const dv = new DataView(new ArrayBuffer(4));
  dv.setUint16(0, hi & 65535);
  dv.setUint16(2, lo & 65535);
  return dv.getFloat32(0);
}
var signed16 = (v) => v & 32768 ? v - 65536 : v;
function valueTable(code, thr) {
  const table = new Float32Array(256).fill(NaN);
  const special = [];
  switch (code) {
    case 94:
    case 153:
    case 99:
    case 154: {
      const min = signed16(thr[0]) / 10;
      const inc = thr[1] / 10;
      const levels = Math.min(thr[2], 254);
      const k = code === 99 || code === 154 ? MS_TO_KT : 1;
      for (let i = 0; i < levels; i++) table[i + 2] = (min + i * inc) * k;
      if (code === 99 || code === 154) special.push({ level: 1, label: "RF" });
      break;
    }
    case 159:
    case 161:
    case 163: {
      const scale = float32(thr[0], thr[1]);
      const offset = float32(thr[2], thr[3]);
      const max = thr[5];
      const leading = thr[6];
      for (let i = leading; i <= max && i < 256; i++) table[i] = (i - offset) / scale;
      special.push({ level: 1, label: "RF" });
      break;
    }
    case 165:
    case 177:
      for (let i = 10; i < 150; i++) table[i] = Math.floor(i / 10);
      special.push({ level: 150, label: "RF" });
      break;
    case 134: {
      const linScale = float16(thr[0]);
      const linOffset = float16(thr[1]);
      const logStart = thr[2];
      const logScale = float16(thr[3]);
      const logOffset = float16(thr[4]);
      for (let i = 2; i < 255; i++) table[i] = i < logStart ? (i - linOffset) / linScale : Math.exp((i - logOffset) / logScale);
      break;
    }
    case 135: {
      const mask = thr[0];
      const scale = thr[1] || 1;
      const offset = thr[2];
      for (let i = 2; i < 256; i++) table[i] = ((i & mask) - offset) / scale;
      break;
    }
    default:
      throw new Error(`Level III product ${code} isn't supported`);
  }
  return { table, special };
}
function parseLevel3(file) {
  let off = 0;
  let site = null;
  if (file[0] === 83 && file[1] === 68 && file[2] === 85 && file[3] === 83) {
    let lines = 0;
    for (let i = 0; i < Math.min(file.length - 2, 64); i++) {
      if (file[i] === 13 && file[i + 1] === 13 && file[i + 2] === 10) {
        if (lines === 1) site = String.fromCharCode(file[i - 3], file[i - 2], file[i - 1]);
        lines++;
        i += 2;
        off = i + 1;
        if (lines === 2) break;
      }
    }
  }
  let msg = file.subarray(off);
  let dv = new DataView(msg.buffer, msg.byteOffset, msg.byteLength);
  const code = dv.getInt16(0);
  if (!L3_CODES.includes(code)) throw new Error(`Level III product ${code} isn't supported`);
  const P = 18;
  const lat = dv.getInt32(P + 2) / 1e3;
  const lon = dv.getInt32(P + 6) / 1e3;
  const heightM = dv.getInt16(P + 10) * 0.3048;
  const volDate = dv.getUint16(P + 22);
  const volTime = dv.getUint32(P + 24);
  const elevation = code === 134 || code === 135 ? 0 : dv.getInt16(P + 40) / 10;
  const thr = Array.from({ length: 16 }, (_, i) => dv.getUint16(P + 42 + i * 2));
  const compression = dv.getInt16(P + 82);
  const symOffset = dv.getUint32(P + 90) * 2;
  if (!symOffset) throw new Error("Level III file has no symbology block");
  if (compression === 1) {
    const head = msg.subarray(0, P + 102);
    const body = bunzip2(msg.subarray(P + 102), Math.min(dv.getUint32(P + 84), MAX_SIZE_HINT));
    const joined = new Uint8Array(head.length + body.length);
    joined.set(head);
    joined.set(body, head.length);
    msg = joined;
    dv = new DataView(msg.buffer, msg.byteOffset, msg.byteLength);
  }
  let p = symOffset;
  if (dv.getInt16(p) !== -1 || dv.getInt16(p + 2) !== 1) throw new Error("Level III symbology block not found");
  p += 10;
  p += 6;
  const packet = dv.getUint16(p);
  if (packet !== 16) throw new Error(`Level III packet ${packet.toString(16)} isn't supported`);
  const firstBin = dv.getInt16(p + 2);
  const nGates = dv.getInt16(p + 4);
  const nRadials = dv.getInt16(p + 12);
  if (nGates <= 0 || nGates > 2048 || nRadials <= 0 || nRadials > 1500) throw new Error("Level III radial array is malformed");
  p += 14;
  const data = new Uint8Array(nRadials * nGates);
  const azStart = new Float32Array(nRadials);
  const azWidth = new Float32Array(nRadials);
  for (let r = 0; r < nRadials; r++) {
    const bytes = dv.getInt16(p);
    azStart[r] = dv.getInt16(p + 2) / 10;
    azWidth[r] = dv.getInt16(p + 4) / 10;
    p += 6;
    data.set(msg.subarray(p, p + Math.min(bytes, nGates)), r * nGates);
    p += bytes + (bytes & 1);
  }
  const gateKm = GATE_KM[code];
  const { table, special } = valueTable(code, thr);
  return {
    code,
    site,
    lat,
    lon,
    heightM,
    time: (volDate - 1) * 864e5 + volTime * 1e3,
    elevation,
    nRadials,
    nGates,
    firstGateKm: (firstBin + 0.5) * gateKm,
    gateKm,
    azStart,
    azWidth,
    data,
    table,
    special
  };
}

// ../../app/src/lib/stormy/kernels/rotation.ts
var rotation = /* @__PURE__ */ program({
  name: "rotation",
  shapes: { "median": { "params": [{ "name": "v", "shape": "sweep", "num": "f32", "out": false }, { "name": "to", "shape": "list", "num": "f32", "out": true }], "returns": [] }, "shear": { "params": [{ "name": "u", "shape": "sweep", "num": "f32", "out": false }, { "name": "azimuth", "shape": "list", "num": "f64", "out": false }, { "name": "width", "shape": "list", "num": "f32", "out": false }, { "name": "first_gate", "shape": "value", "num": "f64", "out": false }, { "name": "gate", "shape": "value", "num": "f64", "out": false }, { "name": "half", "shape": "value", "num": "i32", "out": false }, { "name": "worth", "shape": "list", "num": "f64", "out": false }, { "name": "to", "shape": "list", "num": "f32", "out": true }], "returns": [] }, "nrot": { "params": [{ "name": "v", "shape": "sweep", "num": "f32", "out": false }, { "name": "azimuth", "shape": "list", "num": "f64", "out": false }, { "name": "width", "shape": "list", "num": "f32", "out": false }, { "name": "first_gate", "shape": "value", "num": "f64", "out": false }, { "name": "gate", "shape": "value", "num": "f64", "out": false }, { "name": "half", "shape": "value", "num": "i32", "out": false }, { "name": "worth", "shape": "list", "num": "f64", "out": false }, { "name": "to", "shape": "list", "num": "f32", "out": true }], "returns": [] } },
  messages: [],
  wasm: "AGFzbQEAAAABqAEOYAJ8fAF8YAJ/fwF/YAF8AX1gAn19AX1gA319fQN9fX1gBn99fX19fQF9YBB/f39/f39/f39/f39/f39/AGAIf39/f39/f38AYAd/f39/f39/AGANf39/f39/f39/f39/fwJ/f2Alf39/f39/f39/f39/f398fH9/f39/f39/f39/f39/f39/f39/fwBgEH9/f39/f39/f3x8f39/f38AYAF/AX9gAAACDQEEbWF0aARmbW9kAAADERABAgMDBAUGBwgJCgsLCwwNBQYBAQGAgAIGDAJ/AUGACAt/AUEACwc7BwckbWVtb3J5AgAEJHRvcAMABSRvb3BzAwEGJHJlc2V0ABAGbWVkaWFuAAkFc2hlYXIADQRucm90AA4K2+wBEFACAn8BfSABIQICQANAIAJBAEwEQAwCCyACQX9qIQMgAyABSUUEQEFkJAEACyAAIANBAnRqKgAAIQQgBCAEWwRADAILIAMhAgwACwsgAg8ACxYARAAAAAAAAPB/IAAgACAAYhu2DwALDgAgACABIAAgAV0bDwALDgAgASAAIAAgAV0bDwALVwIDfwZ9IAAgAV0hAyAAIAEgAxshBiABIAAgAxshByAHIAIgByACXSIFGyEIIAYgCF0hBCAGIAggBBshCSAIIAYgBBshCiACIAcgBRshCyAJIAogCw8ACyQAIAEgAiADIAQgBSAAQQNGGyAAQQJGGyAAQQFGGyAARRsPAAv4TQNzfwh83wJ7IAIgAxABIRAgECADTUUEQEHofiQBAAsgAyAPTUUEQEHofiQBAAtBACEiQQAgAyAQayJ7SARAIHsgImtBCE8EQEMAAMB//RMhiwEgDiAQQQJ0aiFgIHshYQJAA0AgIkECdCBgaiEjICMgiwH9CwAAICMgiwH9CwAQICJBCGohIiBhICJrQQhPDQALCwsgIiB7SARAIHsgImv9ESLNA/0MAAAAAAEAAAACAAAAAwAAAP07IYwBIM0D/QwEAAAABQAAAAYAAAAHAAAA/TshjQFDAADAf/0TIY4BIA4gEEECdGogIkECdGohJCAkISUgJSCOASAk/QAAACCMAf1S/QsAACAlII4BICT9AAAQII0B/VL9CwAQCwsgEEEBaiKBASADIoIBIIEBIIIBSBshEUEAIBFOISEgISARt0QAAAAAAADwP6EgAbdjckUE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",
  js: ($) => {
    const { i32: $i32, u32: $u32, nearest: $nearest, copysign: $copysign, bits: $bits, fromBits: $fromBits, stop: $stop, fail: $fail } = $;
    function reset$() {
    }
    reset$();
    function reach(row, row_length) {
      let n = 0, once = 0, once$1 = 0;
      n = row_length;
      L0: for (; ; ) {
        if (n <= 0) {
          break L0;
        }
        once = n + -1 | 0;
        if (!(once >>> 0 < row_length)) throw $stop("place", 7);
        once$1 = row[once];
        if (once$1 === once$1) {
          break L0;
        }
        n = once;
      }
      return n;
    }
    function or_last(x) {
      return Math.fround(x !== x ? Infinity : x);
    }
    function low(a, b) {
      return a < b ? a : b;
    }
    function high(a, b) {
      return a < b ? b : a;
    }
    function in_order(a, b, c) {
      let low$1 = 0, high$1 = 0, low$2 = 0, low$3 = 0, high$2 = 0, high$4 = 0, once = false, once$1 = false, once$2 = false;
      once = a < b;
      low$1 = once ? a : b;
      high$1 = once ? b : a;
      low$2 = (once$2 = high$1 < c) ? high$1 : c;
      once$1 = low$1 < low$2;
      low$3 = once$1 ? low$1 : low$2;
      high$2 = once$1 ? low$2 : low$1;
      high$4 = once$2 ? c : high$1;
      return [low$3, high$2, high$4];
    }
    function pick(k, a, b, c, d, e) {
      return k === 0 ? a : k === 1 ? b : k === 2 ? c : k === 3 ? d : e;
    }
    function smooth(before, before_length, here, here_length, after, after_length, lows, lows_length, mids, mids_length, highs, highs_length, many, many_length, to, to_length) {
      let reach$1 = 0, to$2 = 0, g = 0, or_last$1 = 0, or_last$2 = 0, or_last$3 = 0, g$1 = 0, low$1 = 0, low$2 = 0, low$3 = 0, high$1 = 0, low$4 = 0, high$2 = 0, low$5 = 0, high$3 = 0, low$6 = 0, count = 0, pick$1 = 0, pick$2 = 0, x$1 = 0, x$2 = 0, x$3 = 0, low$7 = 0, high$4 = 0, low$8 = 0, low$9 = 0, high$5 = 0, high$7 = 0, a$9 = 0, b$9 = 0, c$2 = 0, low$10 = 0, high$8 = 0, low$11 = 0, low$12 = 0, high$9 = 0, high$11 = 0, a$17 = 0, b$17 = 0, c$3 = 0, low$13 = 0, high$12 = 0, low$14 = 0, low$15 = 0, high$13 = 0, a$25 = 0, b$25 = 0, b$26 = 0, low$16 = 0, high$16 = 0, low$17 = 0, low$18 = 0, high$17 = 0, high$19 = 0, k = 0, k$1 = 0, safe = false, safe$1 = false, safe$2 = false, safe$3 = false, safe$4 = false, safe$5 = false, safe$6 = false, safe$7 = false, safe$8 = false, safe$9 = false, safe$10 = false, safe$11 = false, safe$12 = false, once = false, once$1 = false, once$2 = false, once$3 = 0, once$4 = 0, once$5 = 0, once$6 = 0, once$7 = 0, once$8 = 0, once$9 = 0, once$10 = 0, once$11 = 0, once$12 = 0, once$13 = 0, once$14 = 0, once$15 = 0, once$16 = false, once$17 = false, once$18 = 0, once$19 = 0, once$20 = false, once$21 = false, once$22 = false, once$23 = false, once$24 = false, once$25 = false, once$26 = false, still = false, still$1 = false, still$2 = false, still$3 = false, still$4 = false, still$5 = false, still$6 = false, still$7 = false, still$8 = false, still$9 = false, still$10 = false, still$11 = false, still$12 = false, once$27 = false, once$28 = false, once$29 = false;
      reach$1 = reach(here, here_length);
      if (!(reach$1 >>> 0 <= here_length >>> 0)) throw $stop("place", 38);
      if (!(here_length >>> 0 <= to_length >>> 0)) throw $stop("place", 38);
      to.fill(NaN, reach$1, reach$1 + (here_length - reach$1 | 0) | 0);
      to$2 = Math.min(reach$1 + 1 | 0, here_length);
      once = 0 >= to$2;
      if (!(once || to$2 - 1 < before_length)) throw $stop("place", 40);
      if (!(once || to$2 - 1 < here_length)) throw $stop("place", 40);
      if (!(once || to$2 - 1 < after_length)) throw $stop("place", 40);
      if (!(once || 1 + to$2 - 1 < lows_length)) throw $stop("place", 41);
      if (!(once || 1 + to$2 - 1 < mids_length)) throw $stop("place", 42);
      if (!(once || 1 + to$2 - 1 < highs_length)) throw $stop("place", 43);
      if (!(once || 1 + to$2 - 1 < many_length)) throw $stop("place", 44);
      for (g = 0; g < to$2; g++) {
        x$1 = before[g];
        or_last$1 = x$1 !== x$1 ? Infinity : x$1;
        x$2 = here[g];
        or_last$2 = x$2 !== x$2 ? Infinity : x$2;
        x$3 = after[g];
        or_last$3 = x$3 !== x$3 ? Infinity : x$3;
        once$1 = or_last$1 < or_last$2;
        low$7 = once$1 ? or_last$1 : or_last$2;
        high$4 = once$1 ? or_last$2 : or_last$1;
        low$8 = (once$27 = high$4 < or_last$3) ? high$4 : or_last$3;
        once$2 = low$7 < low$8;
        low$9 = once$2 ? low$7 : low$8;
        high$5 = once$2 ? low$8 : low$7;
        high$7 = once$27 ? or_last$3 : high$4;
        once$3 = g + 1 | 0;
        lows[once$3] = low$9;
        mids[once$3] = high$5;
        highs[once$3] = high$7;
        once$4 = before[g];
        once$5 = here[g];
        once$6 = after[g];
        many[once$3] = ((once$4 !== once$4 ? 0 : 1) + (once$5 !== once$5 ? 0 : 1) | 0) + (once$6 !== once$6 ? 0 : 1) | 0;
      }
      if (!(0 >= reach$1 || reach$1 - 1 < here_length)) throw $stop("place", 47);
      once$8 = reach$1;
      once$7 = once$8 - 1;
      safe = once$7 < to_length;
      once$9 = lows_length;
      safe$1 = once$7 < once$9;
      once$10 = 1 + once$8 - 1;
      safe$2 = once$10 < once$9;
      once$12 = 2 + once$8 - 1;
      safe$3 = once$12 < once$9;
      once$11 = mids_length;
      safe$4 = once$7 < once$11;
      safe$5 = once$10 < once$11;
      safe$6 = once$12 < once$11;
      once$13 = highs_length;
      safe$7 = once$7 < once$13;
      safe$8 = once$10 < once$13;
      safe$9 = once$12 < once$13;
      once$14 = many_length;
      safe$10 = once$7 < once$14;
      safe$11 = once$10 < once$14;
      safe$12 = once$12 < once$14;
      still = !safe;
      still$1 = !safe$1;
      still$2 = !safe$2;
      still$3 = !safe$3;
      still$4 = !safe$4;
      still$5 = !safe$5;
      still$6 = !safe$6;
      still$7 = !safe$7;
      still$8 = !safe$8;
      still$9 = !safe$9;
      still$10 = !safe$10;
      still$11 = !safe$11;
      still$12 = !safe$12;
      for (g$1 = 0; g$1 < reach$1; g$1++) {
        once$15 = here[g$1];
        if (once$15 !== once$15) {
          if (still) {
            if (!(g$1 >>> 0 < to_length)) throw $stop("place", 48);
          }
          to[g$1] = NaN;
        } else {
          if (still$1) {
            if (!(g$1 >>> 0 < lows_length)) throw $stop("place", 51);
          }
          if (still$2) {
            if (!((g$1 + 1 | 0) >>> 0 < lows_length)) throw $stop("place", 51);
          }
          if (still$3) {
            if (!((g$1 + 2 | 0) >>> 0 < lows_length)) throw $stop("place", 51);
          }
          a$9 = lows[g$1];
          once$18 = g$1 + 1 | 0;
          b$9 = lows[once$18];
          once$19 = g$1 + 2 | 0;
          c$2 = lows[once$19];
          once$16 = a$9 < b$9;
          low$10 = once$16 ? a$9 : b$9;
          high$8 = once$16 ? b$9 : a$9;
          low$11 = (once$28 = high$8 < c$2) ? high$8 : c$2;
          once$17 = low$10 < low$11;
          low$12 = once$17 ? low$10 : low$11;
          high$9 = once$17 ? low$11 : low$10;
          high$11 = once$28 ? c$2 : high$8;
          if (still$4) {
            if (!(g$1 >>> 0 < mids_length)) throw $stop("place", 52);
          }
          if (still$5) {
            if (!(once$18 >>> 0 < mids_length)) throw $stop("place", 52);
          }
          if (still$6) {
            if (!(once$19 >>> 0 < mids_length)) throw $stop("place", 52);
          }
          a$17 = mids[g$1];
          b$17 = mids[once$18];
          c$3 = mids[once$19];
          once$20 = a$17 < b$17;
          low$13 = once$20 ? a$17 : b$17;
          high$12 = once$20 ? b$17 : a$17;
          low$14 = high$12 < c$3 ? high$12 : c$3;
          once$21 = low$13 < low$14;
          low$15 = once$21 ? low$13 : low$14;
          high$13 = once$21 ? low$14 : low$13;
          if (still$7) {
            if (!(g$1 >>> 0 < highs_length)) throw $stop("place", 53);
          }
          if (still$8) {
            if (!(once$18 >>> 0 < highs_length)) throw $stop("place", 53);
          }
          a$25 = highs[g$1];
          b$25 = highs[once$18];
          low$1 = a$25 < b$25 ? a$25 : b$25;
          if (still$9) {
            if (!(once$19 >>> 0 < highs_length)) throw $stop("place", 53);
          }
          b$26 = highs[once$19];
          low$2 = low$1 < b$26 ? low$1 : b$26;
          once$22 = high$9 < low$15;
          low$3 = once$22 ? high$9 : low$15;
          high$1 = once$22 ? low$15 : high$9;
          once$23 = high$1 < high$11;
          low$16 = once$23 ? high$1 : high$11;
          high$16 = once$23 ? high$11 : high$1;
          low$17 = (once$29 = high$16 < high$13) ? high$16 : high$13;
          once$24 = low$16 < low$17;
          low$18 = once$24 ? low$16 : low$17;
          high$17 = once$24 ? low$17 : low$16;
          high$19 = once$29 ? high$13 : high$16;
          once$25 = low$18 < low$2;
          low$4 = once$25 ? low$18 : low$2;
          high$2 = once$25 ? low$2 : low$18;
          once$26 = high$17 < high$2;
          low$5 = once$26 ? high$17 : high$2;
          high$3 = once$26 ? high$2 : high$17;
          low$6 = high$3 < high$19 ? high$3 : high$19;
          if (still$10) {
            if (!(g$1 >>> 0 < many_length)) throw $stop("place", 61);
          }
          if (still$11) {
            if (!(once$18 >>> 0 < many_length)) throw $stop("place", 61);
          }
          if (still$12) {
            if (!(once$19 >>> 0 < many_length)) throw $stop("place", 61);
          }
          count = (many[g$1] + many[once$18] | 0) + many[once$19] | 0;
          if (still) {
            if (!(g$1 >>> 0 < to_length)) throw $stop("place", 62);
          }
          k = (count + -1 | 0) >> 1;
          pick$1 = k === 0 ? low$12 : k === 1 ? low$3 : k === 2 ? low$4 : k === 3 ? low$5 : low$6;
          k$1 = count >> 1;
          pick$2 = k$1 === 0 ? low$12 : k$1 === 1 ? low$3 : k$1 === 2 ? low$4 : k$1 === 3 ? low$5 : low$6;
          to[g$1] = Math.fround(Math.fround(pick$1 + pick$2) * 0.5);
        }
      }
    }
    function medians(v, v_radials, v_gates, v_next, v_prev, wide, to, to_length) {
      let nothing = null, lows_size = 0, lows = null, mids = null, highs = null, many = null, r = 0, there = false, row = null, row_length = 0, there$1 = false, row$1 = null, row_length$1 = 0, from = 0, to$2 = 0, once = 0, once$1 = 0, row_at = 0, row_at$1 = 0, still = null, still$1 = null, still$2 = null, still$3 = null;
      if (!(v_gates >= 0 && v_gates * Float32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 69);
      nothing = new Float32Array(v_gates);
      nothing.fill(NaN, 0, v_gates);
      lows_size = v_gates + 2 | 0;
      if (!(lows_size >= 0 && lows_size * Float32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 70);
      lows = new Float32Array(lows_size);
      if (!(lows_size >= 0 && lows_size * Float32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 71);
      mids = new Float32Array(lows_size);
      if (!(lows_size >= 0 && lows_size * Float32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 72);
      highs = new Float32Array(lows_size);
      if (!(lows_size >= 0 && lows_size * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 73);
      many = new Int32Array(lows_size);
      lows.fill(Infinity, 0, lows_size);
      mids.fill(Infinity, 0, lows_size);
      highs.fill(Infinity, 0, lows_size);
      still = lows;
      still$1 = mids;
      still$2 = highs;
      still$3 = many;
      for (r = 0; r < v_radials; r += 1) {
        once = v_prev[r];
        if (!(once < v_radials)) throw $stop("place", 78);
        there = once >= 0;
        row = there ? v : nothing;
        row_at = there ? Math.imul(there ? once : 0, v_gates) : 0;
        row_length = there ? v_gates : v_gates;
        once$1 = v_next[r];
        if (!(once$1 < v_radials)) throw $stop("place", 79);
        there$1 = once$1 >= 0;
        row$1 = there$1 ? v : nothing;
        row_at$1 = there$1 ? Math.imul(there$1 ? once$1 : 0, v_gates) : 0;
        row_length$1 = there$1 ? v_gates : v_gates;
        from = Math.imul(r, wide);
        to$2 = from + v_gates | 0;
        if (!(from >>> 0 <= to$2 >>> 0)) throw $stop("place", 80);
        if (!(to$2 >>> 0 <= to_length >>> 0)) throw $stop("place", 80);
        smooth(row.subarray(row_at), row_length, v.subarray(Math.imul(r, v_gates)), v_gates, row$1.subarray(row_at$1), row_length$1, still, lows_size, still$1, lows_size, still$2, lows_size, still$3, lows_size, to.subarray(from), to$2 - from | 0);
      }
    }
    function median(v, v_radials, v_gates, v_next, v_prev, to, to_length) {
      medians(v, v_radials, v_gates, v_next, v_prev, v_gates, to, to_length);
    }
    function patch(u, u_radials, u_gates, u_next, u_prev, azimuth, azimuth_length, r, half, near, near_length, off, off_length) {
      let first = 0, last = 0, k = 0, q = 0, q$1 = 0, from = 0, to$1 = 0, k$1 = 0, turn = 0, still = false, once = 0, once$1 = 0, once$2 = false, once$3 = 0;
      first = half;
      last = half;
      if (!(half >>> 0 < near_length)) throw $stop("place", 101);
      near[half] = r;
      for (k = 0; k < half; k += 1) {
        if (first === (half - k | 0)) {
          if (!(first >>> 0 < near_length)) throw $stop("place", 104);
          once = near[first];
          if (!(once >>> 0 < u_radials)) throw $stop("place", 104);
          q = u_prev[once];
          if (q >= 0) {
            first = first + -1 | 0;
            if (!(first >>> 0 < near_length)) throw $stop("place", 106);
            near[first] = q;
          }
        }
        if (last === (half + k | 0)) {
          if (!(last >>> 0 < near_length)) throw $stop("place", 110);
          once$1 = near[last];
          if (!(once$1 >>> 0 < u_radials)) throw $stop("place", 110);
          q$1 = u_next[once$1];
          if (q$1 >= 0) {
            last = last + 1 | 0;
            if (!(last >>> 0 < near_length)) throw $stop("place", 112);
            near[last] = q$1;
          }
        }
      }
      if (!(last !== 2147483647)) throw $stop("size", 116);
      from = first;
      to$1 = last + 1 | 0;
      still = r >>> 0 < azimuth_length;
      once$2 = from >= to$1;
      if (!(once$2 || from >= 0 && to$1 - 1 < near_length)) throw $stop("place", 117);
      if (!(once$2 || still)) throw $stop("place", 117);
      if (!(once$2 || from >= 0 && to$1 - 1 < off_length)) throw $stop("place", 119);
      for (k$1 = from; k$1 < to$1; k$1 += 1) {
        once$3 = near[k$1];
        if (!(once$3 >>> 0 < azimuth_length)) throw $stop("place", 117);
        turn = azimuth[once$3] - azimuth[r];
        off[k$1] = ((turn + 540) % 360 - 180) * 0.017453292519943295;
      }
      return [first, last];
    }
    function slopes(u, u_radials, u_gates, u_next, u_prev, r, near, near_length, off, off_length, first, last, range, range_length, width, gate, half, n_to, n_to_length, g_to, g_to_length, gg_to, gg_to_length, s_to, s_to_length, gs_to, gs_to_length, ss_to, ss_to_length, u_to, u_to_length, gu_to, gu_to_length, su_to, su_to_length, to, to_length) {
      let reach$1 = 0, ahead = 0, to$1 = 0, g = 0, n = 0, turn = 0, turn2 = 0, wind = 0, turn_wind = 0, to$2 = 0, k = 0, x = 0, far = 0, to$3 = 0, i = 0, rows = 0, spread2 = 0, g$1 = 0, slope = 0, b = 0, n$1 = 0, s = 0, ss = 0, across = 0, gs = 0, d = 0, dd = 0, sd = 0, u$1 = 0, su = 0, du = 0, all = 0, part = 0, before = 0, after = 0, from$2 = 0, till = 0, k$1 = 0, x$2 = 0, to$6 = 0, k$2 = 0, x$4 = 0, a = 0, z = 0, known = 0, still = false, still$1 = false, still$2 = false, still$4 = false, still$6 = 0, still$7 = 0, still$8 = false, still$10 = false, safe = false, safe$1 = false, safe$2 = false, safe$3 = false, safe$4 = false, safe$5 = false, safe$6 = false, safe$7 = false, safe$8 = false, safe$9 = false, safe$10 = false, safe$11 = false, safe$12 = false, safe$13 = false, safe$14 = false, safe$15 = false, safe$16 = false, safe$17 = false, safe$18 = false, safe$20 = false, once = false, once$1 = false, once$2 = 0, once$3 = 0, once$4 = 0, once$5 = 0, once$6 = 0, once$7 = 0, once$8 = 0, once$9 = 0, once$10 = 0, once$11 = 0, once$12 = 0, once$13 = 0, once$14 = 0, once$15 = 0, once$16 = false, once$17 = 0, once$18 = false, once$19 = 0, once$20 = false, once$21 = 0, once$22 = 0, once$23 = 0, once$24 = 0, once$25 = 0, once$26 = 0, once$27 = 0, once$28 = 0, once$29 = false, once$30 = 0, here_at = 0, still$11 = false, still$12 = false, still$13 = false, still$14 = false, still$15 = false, still$16 = false, still$17 = false, still$18 = false, still$19 = false, still$20 = false, still$21 = false, still$22 = false, still$23 = false, still$24 = false, still$25 = false, still$26 = false, still$27 = false, still$28 = false, still$29 = false, still$30 = false;
      if (!(r >>> 0 < u_radials)) throw $stop("place", 129);
      here_at = Math.imul(r, u_gates);
      reach$1 = reach(u.subarray(here_at), u_gates);
      ahead = half + 1 | 0;
      to$1 = reach$1 + half | 0;
      still$1 = last !== 2147483647;
      to$2 = last + 1 | 0;
      once = first >= to$2;
      still$2 = once || first >= 0 && to$2 - 1 < near_length;
      once$1 = 0 >= to$1;
      if (!(once$1 || still$1)) throw $stop("size", 139);
      if (!(once$1 || still$2)) throw $stop("place", 140);
      if (!(once$1 || to$1 - 1 < range_length)) throw $stop("place", 147);
      once$2 = ahead;
      if (!(once$1 || once$2 >= 0 && once$2 + to$1 - 1 < n_to_length)) throw $stop("place", 148);
      once$3 = once$2;
      if (!(once$1 || once$3 >= 0 && once$3 + to$1 - 1 < g_to_length)) throw $stop("place", 149);
      once$4 = once$2;
      if (!(once$1 || once$4 >= 0 && once$4 + to$1 - 1 < gg_to_length)) throw $stop("place", 150);
      once$5 = once$2;
      if (!(once$1 || once$5 >= 0 && once$5 + to$1 - 1 < s_to_length)) throw $stop("place", 151);
      once$6 = once$2;
      if (!(once$1 || once$6 >= 0 && once$6 + to$1 - 1 < gs_to_length)) throw $stop("place", 152);
      once$7 = once$2;
      if (!(once$1 || once$7 >= 0 && once$7 + to$1 - 1 < ss_to_length)) throw $stop("place", 153);
      once$8 = once$2;
      if (!(once$1 || once$8 >= 0 && once$8 + to$1 - 1 < u_to_length)) throw $stop("place", 154);
      once$9 = once$2;
      if (!(once$1 || once$9 >= 0 && once$9 + to$1 - 1 < gu_to_length)) throw $stop("place", 155);
      once$10 = once$2;
      if (!(once$1 || once$10 >= 0 && once$10 + to$1 - 1 < su_to_length)) throw $stop("place", 156);
      for (g = 0; g < to$1; g++) {
        n = 0;
        turn = 0;
        turn2 = 0;
        wind = 0;
        turn_wind = 0;
        still = g >>> 0 < u_gates;
        if (!(once || still)) throw $stop("place", 140);
        for (k = first; k < to$2; k += 1) {
          once$11 = near[k];
          if (!(once$11 >>> 0 < u_radials)) throw $stop("place", 140);
          x = u[Math.imul(once$11, u_gates) + g | 0];
          if (x === x) {
            n = n + 1;
            if (!(k >>> 0 < off_length)) throw $stop("place", 142);
            once$12 = off[k];
            turn = turn + once$12;
            turn2 = turn2 + once$12 * once$12;
            once$13 = x;
            wind = wind + once$13;
            turn_wind = turn_wind + once$12 * once$13;
          }
        }
        far = range[g];
        once$14 = g + ahead | 0;
        n_to[once$14] = n;
        once$15 = g;
        g_to[once$14] = once$15 * n;
        gg_to[once$14] = Math.imul(g, g) * n;
        s_to[once$14] = far * turn;
        gs_to[once$14] = far * once$15 * turn;
        ss_to[once$14] = far * far * turn2;
        u_to[once$14] = wind;
        gu_to[once$14] = once$15 * wind;
        su_to[once$14] = far * turn_wind;
      }
      to$3 = to$1 + ahead | 0;
      once$16 = ahead >= to$3;
      if (!(once$16 || once$2 >= 0 && to$3 - 1 < n_to_length)) throw $stop("place", 159);
      if (!(once$16 || -1 + once$2 >= 0 && -1 + to$3 - 1 < n_to_length)) throw $stop("place", 159);
      if (!(once$16 || once$2 >= 0 && to$3 - 1 < g_to_length)) throw $stop("place", 160);
      if (!(once$16 || -1 + once$2 >= 0 && -1 + to$3 - 1 < g_to_length)) throw $stop("place", 160);
      if (!(once$16 || once$2 >= 0 && to$3 - 1 < gg_to_length)) throw $stop("place", 161);
      if (!(once$16 || -1 + once$2 >= 0 && -1 + to$3 - 1 < gg_to_length)) throw $stop("place", 161);
      if (!(once$16 || once$2 >= 0 && to$3 - 1 < s_to_length)) throw $stop("place", 162);
      if (!(once$16 || -1 + once$2 >= 0 && -1 + to$3 - 1 < s_to_length)) throw $stop("place", 162);
      if (!(once$16 || once$2 >= 0 && to$3 - 1 < gs_to_length)) throw $stop("place", 163);
      if (!(once$16 || -1 + once$2 >= 0 && -1 + to$3 - 1 < gs_to_length)) throw $stop("place", 163);
      if (!(once$16 || once$2 >= 0 && to$3 - 1 < ss_to_length)) throw $stop("place", 164);
      if (!(once$16 || -1 + once$2 >= 0 && -1 + to$3 - 1 < ss_to_length)) throw $stop("place", 164);
      if (!(once$16 || once$2 >= 0 && to$3 - 1 < u_to_length)) throw $stop("place", 165);
      if (!(once$16 || -1 + once$2 >= 0 && -1 + to$3 - 1 < u_to_length)) throw $stop("place", 165);
      if (!(once$16 || once$2 >= 0 && to$3 - 1 < gu_to_length)) throw $stop("place", 166);
      if (!(once$16 || -1 + once$2 >= 0 && -1 + to$3 - 1 < gu_to_length)) throw $stop("place", 166);
      if (!(once$16 || once$2 >= 0 && to$3 - 1 < su_to_length)) throw $stop("place", 167);
      if (!(once$16 || -1 + once$2 >= 0 && -1 + to$3 - 1 < su_to_length)) throw $stop("place", 167);
      for (i = ahead; i < to$3; i += 1) {
        once$17 = i + -1 | 0;
        n_to[i] = n_to[i] + n_to[once$17];
        g_to[i] = g_to[i] + g_to[once$17];
        gg_to[i] = gg_to[i] + gg_to[once$17];
        s_to[i] = s_to[i] + s_to[once$17];
        gs_to[i] = gs_to[i] + gs_to[once$17];
        ss_to[i] = ss_to[i] + ss_to[once$17];
        u_to[i] = u_to[i] + u_to[once$17];
        gu_to[i] = gu_to[i] + gu_to[once$17];
        su_to[i] = su_to[i] + su_to[once$17];
      }
      rows = Math.imul(half, 2) + 1 | 0;
      spread2 = Math.imul(half, ahead) / 3;
      to.fill(NaN, 0, to_length);
      still$6 = Math.imul(rows, rows) * 0.5;
      still$7 = gate * gate;
      once$18 = first >= half;
      still$8 = once$18 || first >= 0 && half - 1 < near_length;
      to$6 = last - half | 0;
      still$10 = 0 >= to$6;
      if (!(0 >= reach$1 || reach$1 - 1 < u_gates)) throw $stop("place", 175);
      once$19 = rows;
      once$20 = once$19 >= 0;
      safe = once$20 && once$19 + reach$1 - 1 < n_to_length;
      once$21 = reach$1;
      once$22 = once$21 - 1;
      safe$1 = once$22 < n_to_length;
      safe$2 = once$20 && once$19 + once$21 - 1 < s_to_length;
      safe$3 = once$22 < s_to_length;
      safe$4 = once$20 && once$19 + once$21 - 1 < ss_to_length;
      safe$5 = once$22 < ss_to_length;
      safe$6 = once$22 < range_length;
      safe$7 = once$20 && once$19 + once$21 - 1 < g_to_length;
      safe$8 = once$22 < g_to_length;
      safe$9 = once$20 && once$19 + once$21 - 1 < gg_to_length;
      safe$10 = once$22 < gg_to_length;
      safe$11 = once$20 && once$19 + once$21 - 1 < gs_to_length;
      safe$12 = once$22 < gs_to_length;
      safe$13 = once$20 && once$19 + once$21 - 1 < u_to_length;
      safe$14 = once$22 < u_to_length;
      safe$15 = once$20 && once$19 + once$21 - 1 < su_to_length;
      safe$16 = once$22 < su_to_length;
      safe$17 = once$20 && once$19 + once$21 - 1 < gu_to_length;
      safe$18 = once$22 < gu_to_length;
      safe$20 = once$22 < to_length;
      still$11 = !safe;
      still$12 = !safe$1;
      still$13 = !safe$2;
      still$14 = !safe$3;
      still$15 = !safe$4;
      still$16 = !safe$5;
      once$29 = !safe$6;
      still$17 = !safe$7;
      still$18 = !safe$8;
      still$19 = !safe$9;
      still$20 = !safe$10;
      still$21 = !safe$11;
      still$22 = !safe$12;
      still$23 = !safe$13;
      still$24 = !safe$14;
      still$25 = !safe$15;
      still$26 = !safe$16;
      still$27 = !safe$17;
      still$28 = !safe$18;
      still$29 = !still$8;
      still$30 = !safe$20;
      L5: for (g$1 = 0; g$1 < reach$1; g$1++) {
        once$23 = u[here_at + g$1 | 0];
        if (once$23 === once$23) {
          slope = NaN;
          b = g$1 + rows | 0;
          if (still$11) {
            if (!(b >>> 0 < n_to_length)) throw $stop("place", 178);
          }
          if (still$12) {
            if (!(g$1 >>> 0 < n_to_length)) throw $stop("place", 178);
          }
          n$1 = n_to[b] - n_to[g$1];
          if (still$13) {
            if (!(b >>> 0 < s_to_length)) throw $stop("place", 179);
          }
          if (still$14) {
            if (!(g$1 >>> 0 < s_to_length)) throw $stop("place", 179);
          }
          s = s_to[b] - s_to[g$1];
          if (still$15) {
            if (!(b >>> 0 < ss_to_length)) throw $stop("place", 180);
          }
          if (still$16) {
            if (!(g$1 >>> 0 < ss_to_length)) throw $stop("place", 180);
          }
          ss = ss_to[b] - ss_to[g$1];
          if (once$29) {
            if (!(g$1 >>> 0 < range_length)) throw $stop("place", 182);
          }
          once$30 = range[g$1];
          across = once$30 * width;
          if (n$1 >= still$6 ? ss - s * s / n$1 >= 0.25 * n$1 * spread2 * (across * across) : false) {
            if (still$17) {
              if (!(b >>> 0 < g_to_length)) throw $stop("place", 184);
            }
            if (still$18) {
              if (!(g$1 >>> 0 < g_to_length)) throw $stop("place", 184);
            }
            gs = g_to[b] - g_to[g$1];
            once$24 = g$1;
            d = gate * (gs - once$24 * n$1);
            if (still$19) {
              if (!(b >>> 0 < gg_to_length)) throw $stop("place", 186);
            }
            if (still$20) {
              if (!(g$1 >>> 0 < gg_to_length)) throw $stop("place", 186);
            }
            dd = still$7 * (gg_to[b] - gg_to[g$1] - Math.imul(g$1, 2) * gs + Math.imul(g$1, g$1) * n$1);
            if (still$21) {
              if (!(b >>> 0 < gs_to_length)) throw $stop("place", 187);
            }
            if (still$22) {
              if (!(g$1 >>> 0 < gs_to_length)) throw $stop("place", 187);
            }
            sd = gate * (gs_to[b] - gs_to[g$1] - once$24 * s);
            if (still$23) {
              if (!(b >>> 0 < u_to_length)) throw $stop("place", 188);
            }
            if (still$24) {
              if (!(g$1 >>> 0 < u_to_length)) throw $stop("place", 188);
            }
            u$1 = u_to[b] - u_to[g$1];
            if (still$25) {
              if (!(b >>> 0 < su_to_length)) throw $stop("place", 189);
            }
            if (still$26) {
              if (!(g$1 >>> 0 < su_to_length)) throw $stop("place", 189);
            }
            su = su_to[b] - su_to[g$1];
            if (still$27) {
              if (!(b >>> 0 < gu_to_length)) throw $stop("place", 190);
            }
            if (still$28) {
              if (!(g$1 >>> 0 < gu_to_length)) throw $stop("place", 190);
            }
            du = gate * (gu_to[b] - gu_to[g$1] - once$24 * u$1);
            once$25 = s * dd - sd * d;
            all = n$1 * (ss * dd - sd * sd) - s * once$25 + d * (s * sd - ss * d);
            if (Math.abs(all) > 1e-9 * n$1 * ss * Math.max(dd, 1e-9)) {
              part = n$1 * (su * dd - sd * du) - u$1 * once$25 + d * (s * du - su * d);
              slope = part / all;
            }
          }
          if (slope !== slope) {
            before = NaN;
            after = NaN;
            from$2 = 0;
            till = 0;
            still$4 = g$1 >>> 0 < u_gates;
            if (still$29) {
              if (!still$8) throw $stop("place", 205);
            }
            if (!(once$18 || still$4)) throw $stop("place", 205);
            for (k$1 = first; k$1 < half; k$1 += 1) {
              once$26 = near[k$1];
              if (!(once$26 >>> 0 < u_radials)) throw $stop("place", 205);
              x$2 = u[Math.imul(once$26, u_gates) + g$1 | 0];
              if (x$2 === x$2) {
                before = x$2;
                if (!(k$1 >>> 0 < off_length)) throw $stop("place", 207);
                from$2 = off[k$1];
              }
            }
            if (!(still$10 || still$4)) throw $stop("place", 210);
            for (k$2 = 0; k$2 < to$6; k$2 += 1) {
              once$27 = last - k$2 | 0;
              if (!(once$27 >>> 0 < near_length)) throw $stop("place", 210);
              once$28 = near[once$27];
              if (!(once$28 >>> 0 < u_radials)) throw $stop("place", 210);
              x$4 = u[Math.imul(once$28, u_gates) + g$1 | 0];
              if (x$4 === x$4) {
                after = x$4;
                if (!(once$27 >>> 0 < off_length)) throw $stop("place", 212);
                till = off[once$27];
              }
            }
            a = before;
            if (a !== a) {
              continue L5;
            }
            z = after;
            if (z !== z) {
              continue L5;
            }
            if (once$29) {
              if (!(g$1 >>> 0 < range_length)) throw $stop("place", 216);
            }
            slope = (z - a) / (once$30 * (till - from$2));
          }
          known = slope;
          if (known === known) {
            if (still$30) {
              if (!(g$1 >>> 0 < to_length)) throw $stop("place", 219);
            }
            to[g$1] = known / 1e3;
          }
        }
      }
    }
    function all_slopes(u, u_radials, u_gates, u_next, u_prev, azimuth, azimuth_length, width, width_length, first_gate, gate, half, worth, worth_length, to, to_length) {
      let gates = 0, range = null, g = 0, near_size = 0, near = null, off = null, size = 0, n = null, g$1 = null, gg = null, s = null, gs = null, ss = null, w = null, gw = null, sw = null, row = null, r = 0, patch$1 = 0, patch$2 = 0, from = 0, to$3 = 0, mine_size = 0, i = 0, x = 0, k = 0, still = 0, safe = false, safe$1 = false, still$1 = false, still$2 = 0, still$3 = false, still$4 = false, still$5 = null, still$6 = null, still$7 = null, still$8 = null, still$9 = null, still$10 = null, still$11 = null, still$12 = null, still$13 = null, still$14 = null, still$15 = null, still$16 = null, still$17 = null, still$18 = null, still$19 = null, still$20 = null, still$21 = null, once = 0;
      gates = u_gates - half | 0;
      if (!(u_gates >= 0 && u_gates * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 226);
      range = new Float64Array(u_gates);
      still = gate * 0.5;
      for (g = 0; g < u_gates; g++) {
        range[g] = Math.max(still, first_gate + g * gate);
      }
      near_size = Math.imul(half, 2) + 1 | 0;
      if (!(near_size >= 0 && near_size * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 228);
      near = new Int32Array(near_size);
      if (!(near_size >= 0 && near_size * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 229);
      off = new Float64Array(near_size);
      size = (u_gates + half | 0) + 1 | 0;
      if (!(size >= 0 && size * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 231);
      n = new Float64Array(size);
      if (!(size >= 0 && size * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 232);
      g$1 = new Float64Array(size);
      if (!(size >= 0 && size * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 233);
      gg = new Float64Array(size);
      if (!(size >= 0 && size * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 234);
      s = new Float64Array(size);
      if (!(size >= 0 && size * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 235);
      gs = new Float64Array(size);
      if (!(size >= 0 && size * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 236);
      ss = new Float64Array(size);
      if (!(size >= 0 && size * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 237);
      w = new Float64Array(size);
      if (!(size >= 0 && size * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 238);
      gw = new Float64Array(size);
      if (!(size >= 0 && size * Float64Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 239);
      sw = new Float64Array(size);
      if (!(gates >= 0 && gates * Float32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 240);
      row = new Float32Array(gates);
      row.fill(NaN, 0, gates);
      still$1 = 0 >= gates;
      still$2 = gates - 1;
      safe = still$2 < worth_length;
      still$3 = !safe;
      still$5 = u;
      still$6 = u_next;
      still$7 = u_prev;
      still$8 = azimuth;
      still$9 = near;
      still$10 = off;
      still$11 = range;
      still$12 = n;
      still$13 = g$1;
      still$14 = gg;
      still$15 = s;
      still$16 = gs;
      still$17 = ss;
      still$18 = w;
      still$19 = gw;
      still$20 = sw;
      still$21 = row;
      for (r = 0; r < u_radials; r += 1) {
        [patch$1, patch$2] = patch(still$5, u_radials, u_gates, still$6, still$7, still$8, azimuth_length, r, half, still$9, near_size, still$10, near_size);
        if (!(r >>> 0 < width_length)) throw $stop("place", 243);
        slopes(still$5, u_radials, u_gates, still$6, still$7, r, still$9, near_size, still$10, near_size, patch$1, patch$2, still$11, u_gates, width[r] * 0.017453292519943295, gate, half, still$12, size, still$13, size, still$14, size, still$15, size, still$16, size, still$17, size, still$18, size, still$19, size, still$20, size, still$21, gates);
        from = Math.imul(r, gates);
        to$3 = Math.imul(r + 1 | 0, gates);
        if (!(from >>> 0 <= to$3 >>> 0)) throw $stop("place", 244);
        if (!(to$3 >>> 0 <= to_length >>> 0)) throw $stop("place", 244);
        mine_size = to$3 - from | 0;
        if (!(still$1 || still$2 < mine_size)) throw $stop("place", 246);
        safe$1 = still$2 < mine_size;
        still$4 = !safe$1;
        for (i = 0; i < gates; i++) {
          to[once = from + i | 0] = NaN;
          x = row[i];
          if (x === x) {
            if (still$3) {
              if (!(i >>> 0 < worth_length)) throw $stop("place", 248);
            }
            k = worth[i];
            if (k === k) {
              if (still$4) {
                if (!(i >>> 0 < mine_size)) throw $stop("place", 249);
              }
              to[once] = x * k;
            }
          }
        }
      }
    }
    function shear(u, u_radials, u_gates, u_next, u_prev, azimuth, azimuth_length, width, width_length, first_gate, gate, half, worth, worth_length, to, to_length) {
      let wide = 0, room_size = 0, room = null, r = 0, from = 0, to$2 = 0, once = 0;
      wide = u_gates + half | 0;
      room_size = Math.imul(u_radials, wide);
      if (!(room_size >= 0 && room_size * Float32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 257);
      room = new Float32Array(room_size);
      room.fill(NaN, 0, room_size);
      for (r = 0; r < u_radials; r += 1) {
        from = Math.imul(r, wide);
        to$2 = from + u_gates | 0;
        if (!(from >>> 0 <= to$2 >>> 0)) throw $stop("place", 258);
        if (!(to$2 >>> 0 <= room_size >>> 0)) throw $stop("place", 258);
        once = to$2 - from | 0;
        if (!(once === u_gates)) throw $stop("size", 258);
        room.subarray(from).set(u.subarray(Math.imul(r, u_gates)).subarray(0, once));
      }
      if (!(u_radials >= 0)) throw $stop("size", 259);
      if (!(wide >= 0)) throw $stop("size", 259);
      if (!(u_radials * wide <= room_size)) throw $stop("size", 259);
      if (!(u_radials >= u_radials)) throw $stop("size", 259);
      all_slopes(room, u_radials, wide, u_next, u_prev, azimuth, azimuth_length, width, width_length, first_gate, gate, half, worth, worth_length, to, to_length);
    }
    function nrot(v, v_radials, v_gates, v_next, v_prev, azimuth, azimuth_length, width, width_length, first_gate, gate, half, worth, worth_length, to, to_length) {
      let wide = 0, calm_size = 0, calm = null;
      wide = v_gates + half | 0;
      calm_size = Math.imul(v_radials, wide);
      if (!(calm_size >= 0 && calm_size * Float32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 265);
      calm = new Float32Array(calm_size);
      calm.fill(NaN, 0, calm_size);
      medians(v, v_radials, v_gates, v_next, v_prev, wide, calm, calm_size);
      if (!(v_radials >= 0)) throw $stop("size", 267);
      if (!(wide >= 0)) throw $stop("size", 267);
      if (!(v_radials * wide <= calm_size)) throw $stop("size", 267);
      if (!(v_radials >= v_radials)) throw $stop("size", 267);
      all_slopes(calm, v_radials, wide, v_next, v_prev, azimuth, azimuth_length, width, width_length, first_gate, gate, half, worth, worth_length, to, to_length);
    }
    return { $reset: reset$, median, shear, nrot };
  }
});

// ../../app/src/lib/pro/nexrad/dealias.ts
function clockwise(s) {
  const n = s.nRadials;
  const centre = new Float64Array(n);
  for (let r = 0; r < n; r++) centre[r] = (s.azStart[r] + s.azWidth[r] / 2) % 360;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => centre[a] - centre[b]);
  const next = new Int32Array(n).fill(-1);
  const prev = new Int32Array(n).fill(-1);
  for (let k = 0; n > 1 && k < n; k++) {
    const a = order[k];
    const b = order[(k + 1) % n];
    const gap = (centre[b] - centre[a] + 360) % 360;
    if (gap <= 1.5 * Math.max(s.azWidth[a], s.azWidth[b])) {
      next[a] = b;
      prev[b] = a;
    }
  }
  return { next, prev, centre };
}

// ../../app/src/lib/radar/products.ts
var FAMILIES = {
  reflectivity: {
    id: "reflectivity",
    label: "Base Reflectivity",
    short: "REF",
    unit: "dBZ",
    letters: ["B", "Q", "R"],
    crisp: false,
    legend: [
      { value: 5, color: "#04e9e7" },
      { value: 10, color: "#019ff4" },
      { value: 15, color: "#0300f4" },
      { value: 20, color: "#02fd02" },
      { value: 25, color: "#01c501" },
      { value: 30, color: "#008e00" },
      { value: 35, color: "#fdf802" },
      { value: 40, color: "#e5bc00" },
      { value: 45, color: "#fd9500" },
      { value: 50, color: "#fd0000" },
      { value: 55, color: "#d40000" },
      { value: 60, color: "#bc0000" },
      { value: 65, color: "#f800fd" },
      { value: 70, color: "#9854c6" },
      { value: 75, color: "#fdfdfd" }
    ]
  },
  velocity: {
    id: "velocity",
    label: "Base Velocity",
    short: "VEL",
    unit: "kt",
    letters: ["G", "U", "V"],
    crisp: true,
    legend: [
      { value: -64, color: "#98f0c8" },
      { value: -50, color: "#00e88c" },
      { value: -36, color: "#00b400" },
      { value: -20, color: "#008700" },
      { value: -5, color: "#2b5d2b" },
      { value: 0, color: "#6e6e6e" },
      { value: 5, color: "#6e2020" },
      { value: 20, color: "#9a0000" },
      { value: 36, color: "#d80000" },
      { value: 50, color: "#ff5c5c" },
      { value: 64, color: "#ffc0a0" }
    ]
  },
  srv: {
    id: "srv",
    label: "Storm-Relative Velocity",
    short: "SRV",
    unit: "kt",
    letters: ["S"],
    crisp: true,
    legend: [
      { value: -50, color: "#00e88c" },
      { value: -26, color: "#00b400" },
      { value: -10, color: "#2b5d2b" },
      { value: 0, color: "#6e6e6e" },
      { value: 10, color: "#6e2020" },
      { value: 26, color: "#d80000" },
      { value: 50, color: "#ff5c5c" }
    ]
  },
  cc: {
    id: "cc",
    label: "Correlation Coefficient",
    short: "CC",
    unit: "\u03C1hv",
    letters: ["C"],
    crisp: true,
    legend: [
      { value: 0.2, color: "#1b1b3a" },
      { value: 0.6, color: "#3c3ca8" },
      { value: 0.8, color: "#2fb5d6" },
      { value: 0.9, color: "#28c828" },
      { value: 0.95, color: "#ffd400" },
      { value: 0.97, color: "#ff7a00" },
      { value: 1, color: "#c00000" },
      { value: 1.05, color: "#ff9ef0" }
    ]
  },
  zdr: {
    id: "zdr",
    label: "Differential Reflectivity",
    short: "ZDR",
    unit: "dB",
    letters: ["X"],
    crisp: true,
    legend: [
      { value: -2, color: "#3b3b3b" },
      { value: 0, color: "#9a9a9a" },
      { value: 1, color: "#2d8ae6" },
      { value: 2, color: "#28c828" },
      { value: 3, color: "#ffe100" },
      { value: 4, color: "#ff8c00" },
      { value: 5, color: "#e60000" },
      { value: 6, color: "#ff5aaa" },
      { value: 8, color: "#ffffff" }
    ]
  },
  hc: {
    id: "hc",
    label: "Hydrometeor Classification",
    short: "HC",
    unit: "class",
    letters: ["H"],
    crisp: true,
    legend: [
      { value: 0, color: "#9c9c9c" },
      // biological / clutter
      { value: 1, color: "#e7a2a2" },
      // ice crystals
      { value: 2, color: "#7ec8ff" },
      // dry snow
      { value: 3, color: "#2f58ff" },
      // wet snow
      { value: 4, color: "#76d576" },
      // light/moderate rain
      { value: 5, color: "#058b05" },
      // heavy rain
      { value: 6, color: "#ffd700" },
      // big drops
      { value: 7, color: "#e88e00" },
      // graupel
      { value: 8, color: "#e0000f" }
      // hail
    ]
  }
};

// ../../app/src/lib/pro/scales.ts
var REF_RAMP = "8d817f 8f8576 91886d 938b64 948e5b 979254 9c985e a29f68 a7a571 adac7b b3b384 b9ba8e bfc098 c6c7a2 ccceab d2d4b4 cbcdb4 c4c8b4 bdc1b4 b6bcb4 afb6b4 aab0b5 a4abb5 9fa6b5 99a0b5 939bb5 8993b2 808cb0 7684ad 6c7dab 6276a8 5c71a6 566ca4 4f67a3 4962a1 4460a0 496faa 4f7fb3 548fbd 599fc7 5eaece 5cb6c5 59bebc 57c7b3 54cfaa 51d69f 43d683 36d667 28d64a 1bd62e 0ed514 0ec513 0db512 0ca611 0c9610 0b880f 0b7f0e 0a770d 0a6e0b 0a660a 0e6109 3f7b07 709605 a2b004 d3ca02 ffe101 fad80a f7cf14 f2c51d eebc26 ebb32d efb324 f3b21b f7b212 fbb108 fd0101 eb0404 d80707 c50a0b b30d0e a21011 a60d0e a8090a ac0607 ae0303 fffdff f9e1fe f4c5fe eea9fd e88dfd e474fc ea75fd ef74fd f575fe fa75ff ab00fc 9a00f3 8900eb 7900e2 6800da";
var EET_RAMP = "818181 808585 7f8888 7e8c8c 7c8f8f 7c9293 7a9696 79999a 799d9e 79a2a3 79a6a7 79abac 79afb0 79b3b5 79b7b9 7abcbe 7bc0c2 7dc4c7 7ec8cb 7fcdcf 80d0d3 82d5d8 84d9dc 86dee1 88e2e6 8be7eb 8decef 90f1f4 92f5f9 11007f 13007f 15007f 160080 190080 1a0080 1c0081 1e0087 1f0098 2100a9 2300b9 2400c9 2600da 2700eb 488218 4c8a19 51931c 569b1d 5ba320 60ab21 65b424 6abc25 6fc528 74cd2a 79d52c 7ede2e 83e631 88ee33 8ad533 88882e 90902e 97972d 9e9f2d a5a62c adae2b b4b52a bdbe2c c6c72f d0d131 d9da34 e2e336 eced39 f5f63c 710809 78090a 800a0b 870c0d 8e0d0e 960e0f 9d1011 a41112 ac1213 b31314 bb1516 c31617 ca1718 d2191a c2c2c2 cacaca d2d2d2 dadada e2e2e2 eaeaea f2f2f2 a300bd a600c0 a900c4 ac00c7 af00cb b200ce b500d1";
var VEL_RAMP = "c8018b c8018b c8018b c8018b c8018b 790496 710597 690598 620598 570599 480499 390499 2a0399 1c039a 1d19a1 1d30a8 1d46af 1e5cb6 2177bf 2594c9 29b1d3 2ecedd 36e1e4 46e3e6 56e4e7 66e6e9 75e8eb 85e9ec 93eaed a2ecef b1eef1 a2f0d4 82f3a9 63f77d 43fa52 2bf931 21ed25 17e21a 0dd70f 04cc04 03bf03 03b303 02a702 029b02 028f02 038403 047903 056e03 0d670a 2c6b25 4b6e3f 6a725a 887674 8a7579 8a747b 8a747e 8a7280 876370 804952 7a2f35 731417 710000 7e0000 8b0000 970000 a40000 b20000 c00000 ce0000 dd0000 e60b10 ec1f2e f1334c f7476a fb5a85 fc6b96 fd7ba7 fe8cb8 ff9cc8 ffadc3 ffbcb8 ffccaf ffdca4 ffdf9b ffd591 ffcb87 ffc17d ffb774 feab6b fea062 fd9559 fd8a50 f5814b ed7a47 e57343 dd6c3f d4653a cb5d36 c25531 b94d2d";
function anchored(anchors) {
  return (x) => {
    let i = 0;
    while (i < anchors.length - 2 && x > anchors[i + 1][0]) i++;
    const [x0, v0] = anchors[i];
    const [x1, v1] = anchors[i + 1];
    return v0 + (x - x0) * (v1 - v0) / (x1 - x0);
  };
}
function ramp(colors, valueAt, fromX = 0) {
  return colors.split(" ").map((c, i) => ({ x: i * 5, color: `#${c}` })).filter((s) => s.x >= fromX).map((s) => ({ value: Math.round(valueAt(s.x) * 100) / 100, color: s.color }));
}
var NOAA_REFLECTIVITY = { stops: ramp(REF_RAMP, (x) => (x - 137) / 5), unit: "dBZ", decimals: 0 };
var NOAA_ECHO_TOPS = { stops: ramp(EET_RAMP, (x) => 10 + (x - 89) * 10 / 71.4), unit: "kft", decimals: 0 };
var NOAA_VELOCITY = {
  stops: ramp(
    VEL_RAMP,
    anchored([
      [32, -100],
      [75.5, -80],
      [119, -60],
      [162, -45],
      [206, -20],
      [271.5, 0],
      [315, 20],
      [357.5, 45],
      [401.5, 60],
      [445.5, 80],
      [489, 100]
    ]),
    25
  ),
  unit: "kt",
  decimals: 0,
  special: [{ color: "#c8018b", label: "RF" }]
};
var DECODED_SCALES = {
  ref: { stops: FAMILIES.reflectivity.legend.filter((s, i, a) => i === 0 || s.value > a[i - 1].value), unit: "dBZ", decimals: 1, clearBelow: true },
  vel: { stops: FAMILIES.velocity.legend, unit: "kt", decimals: 0, special: [{ color: "#8a2be2", label: "RF" }] },
  cc: { stops: FAMILIES.cc.legend, unit: "\u03C1hv", decimals: 3, special: [{ color: "#8a2be2", label: "RF" }] },
  zdr: { stops: FAMILIES.zdr.legend, unit: "dB", decimals: 2, special: [{ color: "#8a2be2", label: "RF" }] },
  kdp: {
    stops: [
      { value: -1, color: "#4b4b4b" },
      { value: 0, color: "#8c8c8c" },
      { value: 0.5, color: "#2d8ae6" },
      { value: 1, color: "#28c828" },
      { value: 2, color: "#ffe100" },
      { value: 3, color: "#ff8c00" },
      { value: 4, color: "#e60000" },
      { value: 6, color: "#ff5aaa" },
      { value: 8, color: "#ffffff" }
    ],
    unit: "\xB0/km",
    decimals: 2
  },
  hc: {
    stops: [
      { value: 1, color: "#9c9c9c" },
      { value: 2, color: "#5c5c5c" },
      { value: 3, color: "#e7a2a2" },
      { value: 4, color: "#7ec8ff" },
      { value: 5, color: "#2f58ff" },
      { value: 6, color: "#76d576" },
      { value: 7, color: "#058b05" },
      { value: 8, color: "#ffd700" },
      { value: 9, color: "#e88e00" },
      { value: 10, color: "#e0000f" },
      { value: 11, color: "#b0005a" },
      { value: 12, color: "#ff00ff" },
      { value: 14, color: "#c8c8c8" }
    ],
    unit: "class",
    decimals: 0,
    categorical: true
  },
  vil: {
    stops: [
      { value: 1, color: "#8fb3d9" },
      { value: 5, color: "#2f7fd8" },
      { value: 10, color: "#1fb51f" },
      { value: 15, color: "#0e7d0e" },
      { value: 20, color: "#f2e600" },
      { value: 25, color: "#f2a900" },
      { value: 35, color: "#f25c00" },
      { value: 45, color: "#d60000" },
      { value: 55, color: "#a8006b" },
      { value: 65, color: "#e000e0" },
      { value: 75, color: "#ffffff" }
    ],
    unit: "kg/m\xB2",
    decimals: 1,
    clearBelow: true
  },
  eet: { ...NOAA_ECHO_TOPS, stops: NOAA_ECHO_TOPS.stops.filter((s) => s.value >= 0), clearBelow: true },
  // Normalized rotation (lib/pro/nexrad/nrot.ts), diverging: cyclonic warm (yellow at 1, red at 2.5), anticyclonic cool.
  nrot: {
    stops: [
      { value: -5, color: "#e0c8ff" },
      { value: -3.5, color: "#8a3df0" },
      { value: -2.5, color: "#2b3fe0" },
      { value: -1.75, color: "#1f86ff" },
      { value: -1, color: "#00d2e6" },
      { value: -0.5, color: "#2e5560" },
      { value: 0, color: "#3a3a3a" },
      { value: 0.5, color: "#5e5235" },
      { value: 1, color: "#ffd400" },
      { value: 1.75, color: "#ff8c00" },
      { value: 2.5, color: "#e60000" },
      { value: 3.5, color: "#c0007a" },
      { value: 5, color: "#ffb4f0" }
    ],
    unit: "",
    decimals: 2
  },
  // Probability of tornado debris (lib/pro/nexrad/tds.ts): clear below 50 %, hot over 90.
  ptds: {
    stops: [
      { value: 50, color: "#3b3f5c" },
      { value: 70, color: "#6a6fa8" },
      { value: 80, color: "#2fb5c8" },
      { value: 90, color: "#ffd400" },
      { value: 95, color: "#ff5a00" },
      { value: 100, color: "#ff00d4" }
    ],
    unit: "%",
    decimals: 0,
    clearBelow: true
  }
};

// ../../app/src/lib/pro/nexrad/sweep.ts
var R_EARTH_KM = 6371.0088;
var KA = 4 / 3 * R_EARTH_KM;
var DEG = Math.PI / 180;
var MAX_GAP_BINS = 15;
function azimuthIndex(s) {
  const lut = new Int32Array(3600).fill(-1);
  for (let i = 0; i < s.nRadials; i++) {
    const start = Math.round(s.azStart[i] * 10);
    const width = Math.max(1, Math.min(MAX_GAP_BINS, Math.round(s.azWidth[i] * 10)));
    if (!Number.isFinite(start)) continue;
    for (let k = 0; k < width; k++) lut[((start + k) % 3600 + 3600) % 3600] = i;
  }
  const first = lut.findIndex((v) => v >= 0);
  if (first < 0) return lut;
  for (let k = 0; k < 3600; ) {
    const i = (first + k) % 3600;
    if (lut[i] !== -1) {
      k++;
      continue;
    }
    let len = 0;
    while (len < 3600 && lut[(i + len) % 3600] === -1) len++;
    if (len <= MAX_GAP_BINS) {
      const before = lut[(i + 3599) % 3600];
      const after = lut[(i + len) % 3600];
      for (let j = 0; j < len; j++) lut[(i + j) % 3600] = j < len / 2 ? before : after;
    }
    k += len;
  }
  return lut;
}

// rot2.ts
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
var cpu = () => {
  const c = process.cpuUsage();
  return (c.user + c.system) / 1e3;
};
var B = "https://unidata-nexrad-level3.s3.amazonaws.com/";
var C = JSON.parse(readFileSync("../data/cases.json", "utf8"));
var L = JSON.parse(readFileSync("../data/list_rot.json", "utf8"));
mkdirSync("../data/rot", { recursive: true });
var get = async (k) => {
  for (let i = 0; i < 3; i++) try {
    const r = await fetch(B + k, { signal: AbortSignal.timeout(3e4) });
    if (r.ok) return new Uint8Array(await r.arrayBuffer());
    if (r.status === 404) return null;
  } catch {
  }
  return null;
};
var time = (k) => {
  const [y, m, d, h, i, s] = k.slice(-19).split("_").map(Number);
  return Date.UTC(y, m - 1, d, h, i, s);
};
var VAR = ["raw", "sm3", "sm5", "sm9", "two"];
var S = { files: 0, bytes: 0, parse: 0, shear: 0, map: 0 };
function shears(v, halves) {
  const { prev, next, centre } = clockwise(v), u = new Float32Array(v.nRadials * v.nGates), tab = Float32Array.from(v.table, (x) => x / 1.943844);
  for (let i = 0; i < u.length; i++) u[i] = tab[v.data[i]];
  const worth = Float64Array.from({ length: v.nGates }, (_, g) => v.firstGateKm + g * v.gateKm < 5 ? NaN : 1);
  return rotation.run((s) => halves.map((h) => {
    const out = new Float32Array(u.length);
    s.nrot({ data: u, radials: v.nRadials, gates: v.nGates, next, prev }, centre, v.azWidth, v.firstGateKm, v.gateKm, h, worth, out);
    return out;
  }));
}
function spread(a, rows, cols, r) {
  const b = new Uint8Array(a.length), o = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) if (a[i]) {
    const y = i / cols | 0, x = i - y * cols;
    for (let k = Math.max(0, x - r); k <= Math.min(cols - 1, x + r); k++) if (a[i] > b[y * cols + k]) b[y * cols + k] = a[i];
  }
  for (let i = 0; i < b.length; i++) if (b[i]) {
    const y = i / cols | 0, x = i - y * cols;
    for (let k = Math.max(0, y - r); k <= Math.min(rows - 1, y + r); k++) if (b[i] > o[k * cols + x]) o[k * cols + x] = b[i];
  }
  return o;
}
for (const c of C) {
  if (c.kind !== "tornado" || process.argv[2] && !process.argv[2].split(",").includes(c.id) || existsSync(`../data/rot/${c.id}.raw.gz`)) continue;
  const [n, w, h, wd] = c.box, st = 5e-3, pad = 0.1, rows = Math.round((h + 2 * pad) / st), cols = Math.round((wd + 2 * pad) / st), sw = Object.fromEntries(VAR.map((k) => [k, new Uint8Array(rows * cols)]));
  for (const [site, o] of Object.entries(L[c.id])) {
    let place = null;
    const bt = o.N0B.map((k) => [time(k), k]);
    let echo = null, one = new Uint8Array(rows * cols), before = null;
    for (const [prod, list] of [["N0G", o.N0G]]) for (const k of list) {
      const b = await get(k);
      if (!b) continue;
      const near = bt.reduce((a, x) => !a || Math.abs(x[0] - time(k)) < Math.abs(a[0] - time(k)) ? x : a, null);
      if (!near) continue;
      try {
        if (echo?.k !== near[1]) {
          const e = await get(near[1]);
          if (!e) continue;
          echo = { k: near[1], p: parseLevel3(e) };
          S.bytes += e.length;
        }
        let t = cpu();
        const v = parseLevel3(b);
        S.parse += cpu() - t;
        S.files++;
        S.bytes += b.length;
        t = cpu();
        const [s1, s2, s4] = shears(v, [1, 2, 4]);
        S.shear += cpu() - t;
        t = cpu();
        if (!place) {
          const km = new Float32Array(rows * cols), az = new Uint16Array(rows * cols), R = Math.PI / 180, p1 = v.lat * R;
          for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
            const la = (n + pad - (y + 0.5) * st) * R, dl = (w - pad + (x + 0.5) * st - v.lon) * R, X = Math.cos(la) * Math.sin(dl), Y = Math.cos(p1) * Math.sin(la) - Math.sin(p1) * Math.cos(la) * Math.cos(dl), q = Math.hypot(X, Y);
            km[y * cols + x] = 6371 * Math.asin(Math.min(1, q));
            az[y * cols + x] = Math.floor((Math.atan2(X, Y) / R + 360) % 360 * 10) % 3600;
          }
          place = { km, az };
        }
        const lv = azimuthIndex(v), le = azimuthIndex(echo.p), E = echo.p, mul = lv.length / 3600, mle = le.length / 3600;
        const wet = new Uint8Array(360 * 60);
        for (let r = 0; r < E.nRadials; r++) for (let g = 0; g < E.nGates && g < 960; g++) if (E.table[E.data[r * E.nGates + g]] >= 20) wet[Math.floor(E.azStart[r] + 0.25) % 360 * 60 + (g >> 4)] = 1;
        for (let i = 0; i < rows * cols; i++) {
          const s = place.km[i];
          if (s < 5 || s > 160) continue;
          const a = place.az[i], r = lv[Math.floor(a * mul)];
          if (r < 0) continue;
          const g = Math.floor((s - v.firstGateKm) / v.gateKm);
          if (g < 0 || g >= v.nGates) continue;
          if (!wet[Math.floor(a / 10) * 60 + Math.min(59, Math.floor(s / 4))]) continue;
          const j = r * v.nGates + g, half = 1.25 / s / 873e-5 | 0, A = half <= 1 ? s1 : half <= 3 ? s2 : s4;
          const q = Math.min(255, Math.round(A[j] * 2500));
          if (q > sw.raw[i]) sw.raw[i] = q;
          let m3 = 0, m5 = 0, m9 = 0;
          if (g > 3 && g < v.nGates - 4) {
            for (let d = -4; d <= 4; d++) {
              const x = A[j + d];
              m9 += x;
              if (d >= -2 && d <= 2) m5 += x;
              if (d >= -1 && d <= 1) m3 += x;
            }
          }
          const q3 = Math.max(0, Math.min(255, Math.round(m3 * 833.3))), q5 = Math.max(0, Math.min(255, Math.round(m5 * 500))), q9 = Math.max(0, Math.min(255, Math.round(m9 * 277.8)));
          if (q3 > sw.sm3[i]) sw.sm3[i] = q3;
          if (q5 > sw.sm5[i]) sw.sm5[i] = q5;
          if (q9 > sw.sm9[i]) sw.sm9[i] = q9;
          one[i] = q5;
        }
        const wide1 = spread(one, rows, cols, 5);
        if (before) for (let i = 0; i < one.length; i++) {
          const q = Math.min(one[i], before[i]);
          if (q > sw.two[i]) sw.two[i] = q;
        }
        before = wide1;
        one = new Uint8Array(rows * cols);
        S.map += cpu() - t;
      } catch (e) {
        console.log(k, String(e).slice(0, 80));
      }
    }
  }
  for (const k of VAR) writeFileSync(`../data/rot/${c.id}.${k}.gz`, gzipSync(sw[k]));
  console.log(c.id, VAR.map((k) => sw[k].reduce((m, x) => Math.max(m, x), 0) / 2500), JSON.stringify(S, (_, x) => typeof x === "number" ? Math.round(x) : x));
}
