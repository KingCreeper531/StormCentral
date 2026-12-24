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
function number(kind, v2) {
  const x = Number(v2);
  return kind === "bool" ? !!v2 : kind === "i32" ? x | 0 : kind === "u32" ? x >>> 0 : kind === "f32" ? Math.fround(x) : x;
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
    const v2 = args[i];
    if (p.shape === "value") return void flat.push(number(p.num, v2));
    if (p.shape === "list") {
      take(v2, p.num, p.out, p.name);
      return void flat.push(arrayOf(v2).length);
    }
    const g = v2;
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
  const fix = (kind, v2) => kind === "bool" ? !!v2 : kind === "u32" ? v2 >>> 0 : v2;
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
    const raw2 = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const place = (a) => {
      const at = room(a.byteLength);
      new Uint8Array(memory.buffer, at, a.byteLength).set(raw2(a));
      return at;
    };
    const back = (a, at) => raw2(a).set(new Uint8Array(memory.buffer, at, a.byteLength));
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
          const got = x[fn](...flat.map((v2) => typeof v2 === "object" ? at[v2.array] : v2));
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
      let peek$1 = 0, v2 = 0, p = 0, i = 0, s = 0, once = 0, once$1 = 0;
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
      v2 = peek$1 >>> ((32 - k | 0) >>> 0) | 0;
      at = once$1;
      return v2;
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
      let m = 0, r = 0, b = 0, done = false, to = 0, k = 0, s = 0, more = 0, v2 = 0, j = 0, i = 0, front$1 = 0, still = 0, still$1 = false, still$2 = 0, once = 0, k$ = 0;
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
          v2 = front[0];
          b = b << 1;
          if (!(v2 >>> 0 < count_length)) throw $stop("place", 195);
          count[v2] = count[v2] + more | 0;
          still = v2 & 255;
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
      let w = 0, last = 0, s = 0, i = 0, b = 0, v2 = 0, from = 0, once = 0;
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
          v2 = last & 255;
          from = w;
          if (!(from >>> 0 <= once >>> 0)) throw $stop("place", 350);
          if (!(once >>> 0 <= to_length >>> 0)) throw $stop("place", 350);
          to.fill(v2, from, from + (once - from | 0) | 0);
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
    function block2(w, w_length, size, last, last_length, to, to_length, start) {
      let bits$1 = 0, bits$2 = 0, expected = 0, bits$3 = 0, bits$4 = 0, bits$5 = 0, front = null, total = 0, i = 0, bits$6 = 0, j = 0, eob = 0, bits$7 = 0, bits$8 = 0, selectors = null, order = null, i$1 = 0, i$2 = 0, j$1 = 0, bits$9 = 0, v2 = 0, to$2 = 0, k = 0, lengths = null, fast = null, lim = null, base = null, perm = null, g = 0, bits$10 = 0, len = 0, to$4 = 0, s = 0, bits$11 = 0, bits$12 = 0, from = 0, to$6 = 0, from$1 = 0, to$7 = 0, from$3 = 0, to$9 = 0, count = null, syms = null, here = 0, done = false, i$3 = 0, g$1 = 0, from$4 = 0, to$11 = 0, from$5 = 0, to$12 = 0, from$7 = 0, to$14 = 0, moves$1 = false, to$15 = 0, undo$1 = 0, crc$1 = 0, still = 0, still$1 = 0, still$2 = false, still$3 = false, once = 0, once$1 = 0, once$2 = 0, once$3 = 0, still$5 = null, still$6 = null, still$7 = null, still$8 = null, still$9 = null, still$10 = null, still$11 = null, still$12 = null, still$13 = null, still$14 = null, once$4 = false, once$5 = false, once$6 = 0, once$7 = false, once$8 = false, once$9 = 0;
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
        v2 = order[j$1];
        to$2 = j$1;
        still$1 = j$1 + -1 | 0;
        for (k = 0; k < to$2; k += 1) {
          once = j$1 - k | 0;
          if (!(once >>> 0 < 6)) throw $stop("place", 438);
          once$1 = still$1 - k | 0;
          if (!(once$1 >>> 0 < 6)) throw $stop("place", 438);
          order[once] = order[once$1];
        }
        order[0] = v2;
        selectors[i$2] = v2;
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
            block$1 = block2(still$1, w_size, still, still$2, 9e5, still$3, to_length, end);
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

// ../../app/src/lib/pro/nexrad/level2.ts
var BAM = 180 / 32768;
function unpackRecord(packed, most) {
  try {
    return bunzip2(packed, packed.length * 8, most);
  } catch {
    return null;
  }
}

// vol.ts
var str = (b, o, n) => String.fromCharCode(...b.subarray(o, o + n));
var NAMES2 = { REF: "ref", RHO: "rho", VEL: "vel", ZDR: "zdr" };
function readVolume(file, want = ["REF", "RHO"], unpack2 = unpackRecord) {
  const fv = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (str(file, 0, 4) !== "AR2V") throw new Error("not a volume");
  const v2 = { site: str(file, 20, 4), time: (fv.getUint32(12) - 1) * 864e5 + fv.getUint32(16), lat: 0, lon: 0, h: 0, vcp: 0, cuts: [], bad: 0, ms: { bz: 0, rest: 0 } };
  let angles = [];
  const by = /* @__PURE__ */ new Map();
  let tb = 0;
  const t00 = performance.now();
  for (let pos = 24; pos + 4 <= file.length; ) {
    const size = Math.abs(fv.getInt32(pos));
    pos += 4;
    if (!size || pos + size > file.length) break;
    const t0 = performance.now();
    const rec = unpack2(file.subarray(pos, pos + size));
    tb += performance.now() - t0;
    pos += size;
    if (!rec) {
      v2.bad++;
      continue;
    }
    const dv = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
    for (let p = 0; p + 28 <= rec.length; ) {
      const hw = dv.getUint16(p + 12), type = hw ? rec[p + 15] : 0;
      let step = 2432;
      if (hw === 65535) step = (dv.getUint16(p + 24) << 16 | dv.getUint16(p + 26)) + 12;
      else if (hw && (type === 31 || type === 29)) step = 12 + 2 * hw;
      const o = p + 28;
      if (type === 5 && !angles.length) {
        const n = dv.getUint16(o + 6);
        v2.vcp = dv.getUint16(o + 4);
        for (let i = 0; i < n && i < 40; i++) angles.push(Math.round(dv.getUint16(o + 22 + i * 46) * 36e3 / 65536) / 100);
      } else if (type === 31 && o + 32 < rec.length) {
        const az = dv.getFloat32(o + 12), half = rec[o + 20] === 1, num = rec[o + 22], blocks = dv.getUint16(o + 30);
        let g = by.get(num);
        if (!g) {
          const rows = half ? 720 : 360;
          g = { cut: { el: angles[num - 1] ?? Math.round(dv.getFloat32(o + 24) * 100) / 100, t: (dv.getUint16(o + 8) - 1) * 864e5 + dv.getUint32(o + 4), rows, nyq: 0 }, seen: new Uint8Array(rows) };
          by.set(num, g);
        }
        const c = g.cut, row = Math.min(c.rows - 1, Math.floor((az % 360 + 360) % 360 * c.rows / 360));
        g.seen[row] = 1;
        for (let b = 0; b < blocks; b++) {
          const ptr = dv.getUint32(o + 32 + b * 4), q = o + ptr;
          if (!ptr || q + 28 > rec.length) continue;
          const name = str(rec, q + 1, 3);
          if (name === "VOL" && !v2.lat) {
            v2.lat = dv.getFloat32(q + 8);
            v2.lon = dv.getFloat32(q + 12);
            v2.h = (dv.getInt16(q + 16) + dv.getUint16(q + 18)) / 1e3;
          } else if (name === "RAD") c.nyq = dv.getInt16(q + 16) / 100;
          else if (want.includes(name)) {
            const k = NAMES2[name], ng = dv.getUint16(q + 8), bits = rec[q + 19];
            if (bits !== 8 || !ng || ng > 2048 || q + 28 + ng > rec.length) {
              v2.bad++;
              continue;
            }
            const l = c[k] ??= { first: dv.getUint16(q + 10) / 1e3, gate: dv.getUint16(q + 12) / 1e3, ng, scale: dv.getFloat32(q + 20), offset: dv.getFloat32(q + 24), data: new Uint8Array(c.rows * ng) };
            l.data.set(rec.subarray(q + 28, q + 28 + Math.min(ng, l.ng)), row * l.ng);
          }
        }
      }
      p += Math.max(28, step);
    }
  }
  for (const { cut, seen } of by.values()) for (let r = 0; r < cut.rows; r++) if (!seen[r]) {
    const n = seen[(r + 1) % cut.rows] ? (r + 1) % cut.rows : seen[(r + cut.rows - 1) % cut.rows] ? (r + cut.rows - 1) % cut.rows : -1;
    if (n >= 0) for (const k of ["ref", "rho", "vel", "zdr"]) {
      const l = cut[k];
      if (l) l.data.copyWithin(r * l.ng, n * l.ng, (n + 1) * l.ng);
    }
  }
  v2.cuts = [...by.values()].map((x) => x.cut);
  v2.ms = { bz: tb, rest: performance.now() - t00 - tb };
  return v2;
}

// pack.ts
var KE = 4 / 3 * 6371;
var LIN = new Float64Array(256);
for (let i = 2; i < 256; i++) LIN[i] = 10 ** ((i / 2 - 33) / 10);
var height = (r, el, h0) => Math.sqrt(r * r + KE * KE + 2 * r * KE * Math.sin(el * Math.PI / 180)) - KE + h0;
function pack(v2, o) {
  const pick = /* @__PURE__ */ new Map();
  for (const c of v2.cuts) {
    if (!c.ref) continue;
    const k = Math.round(c.el * 10), p2 = pick.get(k);
    if (!p2 || !!c.rho >= !!p2.rho && c.t >= p2.t || c.rho && !p2.rho) pick.set(k, c);
  }
  const cuts = [...pick.values()].sort((a, b) => a.el - b.el), n = cuts.length;
  const p = { site: v2.site, time: v2.time, lat: v2.lat, lon: v2.lon, h: v2.h, dr: o.dr, reach: o.reach, el: new Float64Array(n), at: new Float64Array(n), rows: new Int32Array(n), gates: new Int32Array(n), off: new Int32Array(n), data: new Uint8Array(0) };
  const parts = [];
  let off = 0;
  cuts.forEach((c, t) => {
    const ref = c.ref, rho = c.rho;
    const rows = c.rows === 720 && o.fine ? 720 : 360, k = c.rows / rows;
    let ng = Math.min(Math.ceil(o.reach / o.dr), Math.ceil((ref.first + ref.ng * ref.gate) / o.dr));
    while (ng > 1 && height((ng - 1) * o.dr, c.el, v2.h) > o.top) ng--;
    const per = Math.round(o.dr / ref.gate), g0 = Math.round(ref.first / ref.gate) - 0;
    const out = new Uint8Array(rows * ng), like = new Float32Array(rows * ng).fill(-1);
    const rowZ = new Float64Array(ng), rowN = new Int32Array(ng), rowR = new Float64Array(ng), rowC = new Int32Array(ng);
    for (let r = 0; r < rows; r++) {
      rowZ.fill(0);
      rowN.fill(0);
      rowR.fill(0);
      rowC.fill(0);
      for (let q = 0; q < k; q++) {
        const a = (r * k + q) * ref.ng, end = Math.min(ref.ng, ng * per - g0), b = (r * k + q) * (rho?.ng ?? 0), rn = rho && rho.gate === ref.gate && rho.first === ref.first ? rho.ng : 0;
        for (let g = 0; g < end; g++) {
          const j = (g + g0) / per | 0, x = ref.data[a + g];
          rowN[j]++;
          if (x > 1) {
            rowZ[j] += LIN[x];
            if (g < rn) {
              const y = rho.data[b + g];
              if (y > 1) {
                rowR[j] += y;
                rowC[j]++;
              }
            }
          }
        }
      }
      for (let j = 0; j < ng; j++) {
        if (rowZ[j] > 0) {
          const db = 10 * Math.log10(rowZ[j] / rowN[j]);
          out[r * ng + j] = db < -10 ? 0 : Math.min(255, Math.round((db + 33) * 2));
          if (rowC[j]) like[r * ng + j] = (rowR[j] / rowC[j] - rho.offset) / rho.scale;
        }
      }
    }
    if (o.clean !== false && rho) sweepClean(out, like, rows, ng, c.el, v2.h, o.dr);
    p.el[t] = c.el;
    p.at[t] = c.t;
    p.rows[t] = rows;
    p.gates[t] = ng;
    p.off[t] = off;
    parts.push(out);
    off += out.length;
  });
  p.data = new Uint8Array(off);
  parts.forEach((x, t) => p.data.set(x, p.off[t]));
  return p;
}
function sweepClean(out, like, rows, ng, el, h0, dr) {
  let end = ng;
  while (end > 1 && height((end - 1) * dr, el, 0) > 5) end--;
  const drop = new Uint8Array(rows * end);
  for (let r = 0; r < rows; r++) for (let j = 0; j < end; j++) {
    const i = r * ng + j;
    if (!out[i]) continue;
    let s = 0, n = 0;
    for (let a = -1; a <= 1; a++) {
      const q = (r + a + rows) % rows * ng;
      for (let b = Math.max(0, j - 1); b <= Math.min(ng - 1, j + 1); b++) {
        const y = like[q + b];
        if (y >= 0) {
          s += y;
          n++;
        }
      }
    }
    if (n && s / n < 0.9 && out[i] < 146) drop[r * end + j] = 1;
  }
  for (let r = 0; r < rows; r++) for (let j = 0; j < end; j++) if (drop[r * end + j]) out[r * ng + j] = 0;
}
function save(p) {
  const { data, ...h } = p;
  const j = new TextEncoder().encode(JSON.stringify(h, (_, x) => ArrayBuffer.isView(x) ? Array.from(x) : x) + "\n");
  const b = new Uint8Array(j.length + data.length);
  b.set(j);
  b.set(data, j.length);
  return b;
}

// cube.ts
var K = 40;
var DZ = 0.5;
var RULE = { join: "mean", L: 100, none: 0, reach: 250, least: 5 };
function tables(p, rule) {
  const T = p.el.length, n = Math.ceil(Math.min(rule.reach, p.reach) / p.dr), low = new Int8Array(n * K).fill(-1), part = new Float32Array(n * K), gate = new Int16Array(n * T).fill(-1), wgt = new Float32Array(n);
  const hs = new Float64Array(T);
  for (let i = 0; i < n; i++) {
    const s = (i + 0.5) * p.dr, f2 = s / KE;
    wgt[i] = Math.exp(-((s / rule.L) ** 2)) + 1e-6;
    for (let t = 0; t < T; t++) {
      const e = p.el[t] * Math.PI / 180, r = KE * Math.sin(f2) / Math.cos(e + f2);
      hs[t] = KE * Math.cos(e) / Math.cos(e + f2) - KE + p.h;
      const g = Math.floor(r / p.dr);
      if (g < p.gates[t]) gate[i * T + t] = g;
    }
    const half = s * 0.5 * Math.PI / 180;
    for (let k = 0; k < K; k++) {
      const z = (k + 1) * DZ;
      if (z < hs[0] - half || z > hs[T - 1] + half) continue;
      let t = 0;
      while (t < T - 1 && hs[t + 1] <= z) t++;
      if (gate[i * T + t] < 0) continue;
      low[i * K + k] = t;
      part[i * K + k] = z <= hs[0] || t === T - 1 || gate[i * T + t + 1] < 0 ? 0 : (z - hs[t]) / (hs[t + 1] - hs[t]);
    }
  }
  const column = new Uint8Array(360 * n);
  for (let t = 0; t < T; t++) {
    const two = p.rows[t] === 720 ? 2 : 1, ng = p.gates[t];
    for (let a = 0; a < 360; a++) for (let i = 0; i < n; i++) {
      const g = gate[i * T + t];
      if (g < 0) continue;
      for (let q = 0; q < two; q++) {
        const x = p.data[p.off[t] + (a * two + q) * ng + g];
        if (x > column[a * n + i]) column[a * n + i] = x;
      }
    }
  }
  return { n, low, part, gate, column, wgt };
}
var VAL = new Float32Array(256);
function block(box, radars, env2, rule) {
  const N = box.rows * box.cols, out = { comp: new Uint8Array(N), top18: new Uint8Array(N), top30: new Uint8Array(N), top50: new Uint8Array(N), top60: new Uint8Array(N), shi: new Float32Array(N), vil: new Uint8Array(N), cells: 0, pairs: 0 };
  const M = radars.length;
  if (!M) return out;
  VAL[0] = VAL[1] = rule.none;
  for (let i = 2; i < 256; i++) VAL[i] = Math.max(rule.none, i / 2 - 33);
  const dist = new Int16Array(M * N), dir = new Int16Array(M * N), wet = new Uint8Array(N), R = Math.PI / 180, least = 66 + 2 * rule.least;
  for (let m = 0; m < M; m++) {
    const { p, t } = radars[m], s1 = Math.sin(p.lat * R), c1 = Math.cos(p.lat * R), sl = new Float64Array(box.cols), cl = new Float64Array(box.cols);
    for (let x = 0; x < box.cols; x++) {
      const d = (box.west + (x + 0.5) * box.step - p.lon) * R;
      sl[x] = Math.sin(d);
      cl[x] = Math.cos(d);
    }
    for (let y = 0; y < box.rows; y++) {
      const la = (box.north - (y + 0.5) * box.step) * R, s2 = Math.sin(la), c2 = Math.cos(la), a = c1 * s2, b = s1 * c2;
      for (let x = 0; x < box.cols; x++) {
        const X = c2 * sl[x], Y = a - b * cl[x], q = X * X + Y * Y, i = 6371 * Math.sqrt(q) * (1 + q / 6) / p.dr | 0, c = m * N + y * box.cols + x;
        if (i >= t.n) {
          dist[c] = -1;
          continue;
        }
        let h = Math.atan2(X, Y) / R * 2;
        if (h < 0) h += 720;
        let d = h | 0;
        if (d > 719) d = 719;
        dist[c] = i;
        dir[c] = d;
        if (t.column[(d >> 1) * t.n + i] >= least) wet[y * box.cols + x] = 1;
      }
    }
  }
  const sum = new Float64Array(K), wt = new Float64Array(K), col = new Float64Array(K + 1), join = rule.join;
  for (let y = 0; y < box.rows; y++) for (let x = 0; x < box.cols; x++) {
    const c = y * box.cols + x;
    if (!wet[c]) continue;
    out.cells++;
    sum.fill(0);
    wt.fill(0);
    for (let m = 0; m < M; m++) {
      const i = dist[m * N + c];
      if (i < 0) continue;
      out.pairs++;
      const { p, t } = radars[m], T = p.el.length, d = dir[m * N + c], w = t.wgt[i], D = p.data;
      let was = -1, v0 = 0, v1 = 0;
      for (let k = 0, e = i * K; k < K; k++, e++) {
        const lo = t.low[e];
        if (lo < 0) continue;
        if (lo !== was) {
          was = lo;
          v0 = VAL[D[p.off[lo] + (p.rows[lo] === 720 ? d : d >> 1) * p.gates[lo] + t.gate[i * T + lo]]];
          const g = lo + 1 < T ? t.gate[i * T + lo + 1] : -1;
          v1 = g < 0 ? v0 : VAL[D[p.off[lo + 1] + (p.rows[lo + 1] === 720 ? d : d >> 1) * p.gates[lo + 1] + g]];
        }
        const v2 = v0 + (v1 - v0) * t.part[e];
        if (join === "mean") {
          sum[k] += w * v2;
          wt[k] += w;
        } else if (join === "max") {
          if (!wt[k] || v2 > sum[k]) sum[k] = v2;
          wt[k] = 1;
        } else if (w > wt[k]) {
          sum[k] = v2;
          wt[k] = w;
        }
      }
    }
    let best = -99, vil = 0;
    for (let k = 0; k < K; k++) {
      const v2 = col[k] = wt[k] > 0 ? join === "mean" ? sum[k] / wt[k] : sum[k] : -99;
      if (v2 > best) best = v2;
    }
    col[K] = -99;
    if (best < rule.least) continue;
    out.comp[c] = Math.round((best + 33) * 2);
    const top = (T) => {
      if (best < T) return 0;
      let k = K - 1;
      while (col[k] < T) k--;
      const u = col[k + 1], z = (k + 1) * DZ + (u > -99 ? (col[k] - T) / (col[k] - u) * DZ : 0);
      return Math.min(255, Math.max(1, Math.round(z * 10)));
    };
    out.top18[c] = top(18);
    out.top30[c] = top(30);
    out.top50[c] = top(50);
    out.top60[c] = top(60);
    if (best >= 18) {
      for (let k = 0; k < K; k++) if (col[k] >= 18) vil += 344e-8 * 10 ** (Math.min(56, col[k]) / 10 * (4 / 7)) * DZ * 1e3;
      out.vil[c] = Math.min(255, Math.round(vil * 2));
    }
    if (best > 40) {
      const la = box.north - (y + 0.5) * box.step, lo = box.west + (x + 0.5) * box.step, e = Math.min(env2.rows - 1, Math.max(0, Math.floor((env2.lat0 - la) / env2.step))) * env2.cols + Math.min(env2.cols - 1, Math.max(0, Math.floor((lo - env2.lon0) / env2.step))), h0 = env2.zero[e], h2 = env2.m20[e];
      let s = 0;
      for (let k = 0; k < K; k++) {
        const v2 = col[k], z = (k + 1) * DZ;
        if (v2 <= 40 || z <= h0) continue;
        const wT = z >= h2 ? 1 : (z - h0) / (h2 - h0), wZ = v2 >= 50 ? 1 : (v2 - 40) / 10;
        s += wT * wZ * 5e-6 * 10 ** (0.084 * v2) * DZ * 1e3;
      }
      out.shi[c] = 0.1 * s;
    }
  }
  return out;
}

// t_one.ts
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
var cpu = () => {
  const c = process.cpuUsage();
  return (c.user + c.system) / 1e3;
};
var raw = readFileSync("../data/env_2025051703.bin");
var f = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
var env = { rows: 350, cols: 700, lat0: 55, lon0: -130, step: 0.1, zero: f.subarray(0, 245e3), m20: f.subarray(245e3) };
var v = readVolume(new Uint8Array(readFileSync("../tmp/w.bin")));
for (const [dr, fine, step] of [[1, false, 0.01], [0.5, true, 5e-3]]) for (let k = 0; k < 3; k++) {
  let t = cpu();
  const p = pack(v, { dr, reach: 300, fine, top: 20 });
  const a = cpu() - t;
  t = cpu();
  const tb = tables(p, RULE);
  const b = cpu() - t;
  t = cpu();
  const n = Math.round(4 / step), o = block({ north: 39, west: -85, step, rows: n, cols: n }, [{ p, t: tb }], env, RULE);
  const c = cpu() - t;
  if (k === 2) {
    const mesh = o.shi.reduce((m, x) => Math.max(m, x), 0);
    console.log(dr, "pack ms", a.toFixed(0), "MB", (p.data.length / 1e6).toFixed(2), "gz", (gzipSync(save(p), { level: 1 }).length / 1e6).toFixed(2), "tables", b.toFixed(0), "block", c.toFixed(0), "ms cells", o.cells, "of", n * n, "MESH in", (2.54 * Math.sqrt(mesh) / 25.4).toFixed(2), "comp max", Math.max(...o.comp.subarray(0, 1e5)) / 2 - 33, "top18", o.top18.reduce((m, x) => Math.max(m, x), 0) / 10);
  }
}
