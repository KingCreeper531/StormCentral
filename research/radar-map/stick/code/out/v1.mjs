// ../../../../app/src/lib/stormy/runtime.ts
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
  const take = (from, kind, out2, name, need = 0) => {
    const a = arrayOf(from);
    if (!NAMES[kind].includes(a.constructor.name)) throw bad(`${name} should be a ${NAMES[kind][0]}`);
    if (!(a.length >= need)) throw bad(`${name} is too short`);
    flat.push({ array: arrays.push({ from, out: out2, name }) - 1 });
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

// ../../../../app/src/lib/stormy/kernels/bzip2.ts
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
      let w_size = 0, w = null, i = 0, from = 0, i$1 = 0, last = null, streams = 0, end = 0, bits$1 = 0, bits$2 = 0, bits$3 = 0, either = false, bits$4 = 0, level2 = 0, bits$5 = 0, bits$6 = 0, block$1 = 0, bits$7 = 0, bits$8 = 0, still = 0, once = 0, once$1 = false, once$2 = 0, once$3 = 0, still$1 = null, still$2 = null, still$3 = null, still$4 = null;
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
        level2 = bits$4 + -48 | 0;
        if (level2 < 1 ? true : level2 > 9) {
          throw $fail("bzip2: bad block size");
        }
        still = Math.imul(level2, 1e5);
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

// ../../../../app/src/lib/pro/nexrad/bzip2.ts
var ROOM = 13e5;
var MOST_HINTED = 4e6;
function bunzip2(data, sizeHint = data.length * 6, most = Infinity) {
  for (let size = Math.min(most, Math.max(ROOM, Math.min(sizeHint, MOST_HINTED))); ; size = Math.min(most, size * 4)) {
    const out2 = bzip2.run((stormy) => {
      const to = stormy.room(Uint8Array, size);
      const used = stormy.unpack(data, to);
      return used < 0 ? null : to.array.slice(0, used);
    });
    if (out2) return out2;
    if (size >= most) throw new Error("bzip2: unpacks to too much");
  }
}

// ../../../../app/src/lib/pro/nexrad/level3.ts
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
  const P2 = 18;
  const lat = dv.getInt32(P2 + 2) / 1e3;
  const lon = dv.getInt32(P2 + 6) / 1e3;
  const heightM = dv.getInt16(P2 + 10) * 0.3048;
  const volDate = dv.getUint16(P2 + 22);
  const volTime = dv.getUint32(P2 + 24);
  const elevation = code === 134 || code === 135 ? 0 : dv.getInt16(P2 + 40) / 10;
  const thr = Array.from({ length: 16 }, (_, i) => dv.getUint16(P2 + 42 + i * 2));
  const compression = dv.getInt16(P2 + 82);
  const symOffset = dv.getUint32(P2 + 90) * 2;
  if (!symOffset) throw new Error("Level III file has no symbology block");
  if (compression === 1) {
    const head = msg.subarray(0, P2 + 102);
    const body = bunzip2(msg.subarray(P2 + 102), Math.min(dv.getUint32(P2 + 84), MAX_SIZE_HINT));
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

// ../../../../app/src/lib/radar/products.ts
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

// ../../../../app/src/lib/pro/scales.ts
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

// ../../../../app/src/lib/pro/nexrad/sweep.ts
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

// cleanb.ts
var BIOLOGICAL = 10;
var CLUTTER = 20;
var BIG_DROPS = 80;
var UNKNOWN = 140;
var SIDE = 2;
var ALONG = 4;
function sums(v, nR, nG) {
  const row = new Int16Array(nR * nG), out2 = new Int16Array(nR * nG);
  for (let r = 0; r < nR; r++) {
    let s = 0;
    const o = r * nG;
    for (let g = -ALONG; g < nG; g++) {
      if (g + ALONG < nG) s += v[o + g + ALONG];
      if (g - ALONG - 1 >= 0) s -= v[o + g - ALONG - 1];
      if (g >= 0) row[o + g] = s;
    }
  }
  for (let r = 0; r < nR; r++)
    for (let k = -SIDE; k <= SIDE; k++) {
      const q = (r + k + nR) % nR * nG, o = r * nG;
      for (let g = 0; g < nG; g++) out2[o + g] += row[q + g];
    }
  return out2;
}
function clean(b, h, e) {
  const nR = h.nRadials, nG = h.nGates, R2 = b.nRadials, G = b.nGates;
  const good = new Int8Array(nR * nG), sure = new Int8Array(nR * nG);
  for (let i = 0; i < good.length; i++) {
    const k = h.data[i];
    good[i] = k >= 30 && k < UNKNOWN ? 1 : k === BIOLOGICAL || k === CLUTTER ? -1 : 0;
    sure[i] = k === BIG_DROPS ? -1 : good[i];
  }
  const a = sums(good, nR, nG), s = sums(sure, nR, nG);
  const lut = azimuthIndex(h), top = e && azimuthIndex(e), keep = new Uint8Array(R2 * G);
  for (let r = 0; r < R2; r++) {
    const bin = Math.floor((b.azStart[r] + b.azWidth[r] / 2) * 10) % 3600, q = lut[bin], qe = top ? top[bin] : -1, o = r * G;
    for (let g = 0; g < G; g++) {
      if (b.data[o + g] < 2) continue;
      const eg = g / 4 | 0, t = qe >= 0 && eg < e.nGates ? e.table[e.data[qe * e.nGates + eg]] : NaN, kft = Number.isNaN(t) ? 0 : t;
      const i = q * nG + g, inside = q >= 0 && g < nG;
      keep[o + g] = kft >= 18 || (inside ? s[i] > 0 || a[i] > 0 && kft >= 10 : kft >= 10) ? 1 : 0;
    }
  }
  const n = sums(keep, R2, G);
  for (let i = 0; i < keep.length; i++) if (n[i] < 9) keep[i] = 0;
  return keep;
}

// v1.ts
import { readFileSync, writeFileSync } from "node:fs";
var D = Math.PI / 180;
var KA2 = 4 / 3 * R_EARTH_KM;
var MAX = 460;
var dir = process.argv[2];
var all = JSON.parse(readFileSync(dir + "/list.json", "utf8"));
var R = [];
var cpu = () => {
  const c = process.cpuUsage();
  return (c.user + c.system) / 1e6;
};
var t0 = cpu();
for (const [s, f] of Object.entries(all)) {
  if (!f || f.N0B[2] > 720) continue;
  try {
    const load = (p) => parseLevel3(new Uint8Array(readFileSync(dir + "/" + f[p][0])));
    const may = (p) => {
      try {
        return f[p] ? load(p) : null;
      } catch (err) {
        console.log(s, p, "damaged, goes on without:", String(err));
        return null;
      }
    };
    const b = load("N0B"), h = may("N0H"), e = may("EET"), keep = h ? clean(b, h, e) : new Uint8Array(b.data.length).fill(1);
    for (let i = 0; i < keep.length; i++) if (!keep[i] || b.data[i] < 76) b.data[i] = 0;
    const el = b.elevation * D, p1 = b.lat * D;
    R.push({ s, age: f.N0B[2], b, az: azimuthIndex(b), p1, l1: b.lon * D, c1: Math.cos(p1), s1: Math.sin(p1), el, ce: Math.cos(el), h: b.heightM / 1e3 });
  } catch (err) {
    console.log(s, String(err));
  }
}
var t1 = cpu();
var dist = (r, lat, lon) => {
  const a = Math.sin((lat - r.p1) / 2) ** 2 + r.c1 * Math.cos(lat) * Math.sin((lon - r.l1) / 2) ** 2;
  return 2 * R_EARTH_KM * Math.asin(Math.sqrt(a));
};
var beam = (r, km) => km > MAX ? Infinity : r.h + KA2 * r.ce / Math.cos(r.el + km / KA2) - KA2;
var W = 14e3;
var H = 7e3;
var S = 5e-3;
var LAT0 = 55;
var LON0 = -130;
var B = 20;
var CW = W / B + 1;
var CH = H / B + 1;
var own = new Int16Array(CW * CH).fill(-1);
var best = new Float32Array(CW * CH).fill(Infinity);
R.forEach((r, k) => {
  const la = r.p1 / D, lo = r.l1 / D, dla = MAX / 111, dlo = dla / Math.cos((Math.abs(la) + dla) * D);
  for (let j = Math.max(0, Math.floor((LAT0 - la - dla) / S / B)); j <= Math.min(CH - 1, Math.ceil((LAT0 - la + dla) / S / B)); j++) for (let i = Math.max(0, Math.floor((lo - dlo - LON0) / S / B)); i <= Math.min(CW - 1, Math.ceil((lo + dlo - LON0) / S / B)); i++) {
    const h = beam(r, dist(r, (LAT0 - j * B * S) * D, (LON0 + i * B * S) * D));
    if (h < best[j * CW + i]) {
      best[j * CW + i] = h;
      own[j * CW + i] = k;
    }
  }
});
var level = (r, lat, lon, cl, sl) => {
  const dl = lon - r.l1, sh = Math.sin(dl / 2), sp = Math.sin((lat - r.p1) / 2), phi = 2 * R_EARTH_KM * Math.asin(Math.sqrt(sp * sp + r.c1 * cl * sh * sh)) / KA2;
  const g = KA2 * Math.sin(phi) / Math.cos(r.el + phi) / 0.25 | 0;
  if (g >= r.b.nGates) return 255;
  let t = Math.atan2(Math.sin(dl) * cl, r.c1 * sl - r.s1 * cl * Math.cos(dl)) / D * 10;
  if (t < 0) t += 3600;
  const q = r.az[t >= 3600 ? 0 : t | 0];
  return q < 0 ? 255 : r.b.data[q * r.b.nGates + g];
};
var near = (c, lat, lon) => {
  let b = Infinity, w = -1;
  for (const k of c) if (k >= 0) {
    const h = beam(R[k], dist(R[k], lat, lon));
    if (h < b) {
      b = h;
      w = k;
    }
  }
  return w;
};
var out = new Uint8Array(W * H).fill(255);
var age = new Uint8Array((CW - 1) * (CH - 1)).fill(255);
for (let y = 0; y < H; y++) {
  const lat = (LAT0 - (y + 0.5) * S) * D, cl = Math.cos(lat), sl = Math.sin(lat), j = y / B | 0;
  for (let i = 0; i < W / B; i++) {
    const c = [own[j * CW + i], own[j * CW + i + 1], own[(j + 1) * CW + i], own[(j + 1) * CW + i + 1]], same = c[0] === c[1] && c[1] === c[2] && c[2] === c[3];
    if (c[0] >= 0 && y % B === 0) age[j * (CW - 1) + i] = Math.min(254, Math.round(R[c[0]].age / 5));
    if (same && c[0] < 0) continue;
    for (let x = i * B; x < (i + 1) * B; x++) {
      const lon = (LON0 + (x + 0.5) * S) * D, w = same ? c[0] : near(c, lat, lon);
      if (w >= 0) out[y * W + x] = level(R[w], lat, lon, cl, sl);
    }
  }
}
writeFileSync(process.argv[3], out);
writeFileSync(process.argv[3] + ".age", age);
var P = JSON.parse(readFileSync(process.argv[4], "utf8"));
var pts = {};
var idx = R.map((_, k) => k);
for (const [id, la, lo] of P) {
  const lat = la * D, lon = lo * D, w = near(idx, lat, lon);
  if (w >= 0) pts[id] = [level(R[w], lat, lon, Math.cos(lat), Math.sin(lat)), R[w].age, R[w].s];
}
writeFileSync(process.argv[3] + ".pts", JSON.stringify(pts));
console.log(R.length, "radars, processor s: decode+clean", (t1 - t0).toFixed(1), "join", (cpu() - t1).toFixed(1), "most memory MB", (process.resourceUsage().maxRSS / 1e3).toFixed(0));
