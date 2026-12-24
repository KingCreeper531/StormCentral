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
    const d2 = x - f2;
    const r = d2 < 0.5 || d2 === 0.5 && f2 % 2 === 0 ? f2 : f2 + 1;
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
  shape.params.forEach((p, i2) => {
    const v = args[i2];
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
  arrays.forEach((a, i2) => {
    if (!a.out) return;
    const x = arrayOf(a.from);
    arrays.forEach((b, j) => {
      const y = arrayOf(b.from);
      if (i2 !== j && x.buffer === y.buffer && x.byteOffset < y.byteOffset + y.byteLength && y.byteOffset < x.byteOffset + x.byteLength) throw bad(`${a.name} is written to, so ${b.name} can't be the same array`);
    });
  });
  return { arrays, flat };
}
var result = (shape, got) => {
  if (!shape.returns.length) return void 0;
  const fix = (kind, v) => kind === "bool" ? !!v : kind === "u32" ? v >>> 0 : v;
  return shape.returns.length === 1 ? fix(shape.returns[0], got) : shape.returns.map((k, i2) => fix(k, got[i2]));
};
function program(source) {
  const { name, shapes } = source;
  let compiled;
  let kept = null;
  let rest;
  let plain2 = null;
  const bytes = () => Uint8Array.from(atob(source.wasm), (c) => c.charCodeAt(0));
  const imports = { math: { ...Object.fromEntries(["sin", "cos", "tan", "asin", "acos", "atan", "atan2", "exp", "log", "log2", "log10", "pow", "hypot"].map((n) => [n, Math[n]])), fmod: (a, b) => a % b } };
  const start2 = () => {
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
          arrays.forEach((a, i2) => {
            if (a.out && !isHeld(a.from)) back(a.from, at2[i2]);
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
      const x = engine === "js" ? null : start2();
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
    engine: () => forced ?? (start2() ? "wasm" : "js")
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
    let at2;
    let limit;
    let n;
    let run;
    let bit;
    let got;
    let odd;
    let turn2;
    let busy;
    let lastb;
    let same;
    function reset$() {
      at2 = 0;
      limit = 0;
      n = 0;
      run = 0;
      bit = 1;
      got = 0;
      odd = false;
      turn2 = 0;
      busy = 0;
      lastb = -1;
      same = 0;
    }
    reset$();
    function init$() {
      let i2 = 0, entry$1 = 0;
      for (i2 = 0; i2 < 2048; i2 += 1) {
        entry$1 = entry(i2);
        CRC[i2] = entry$1;
      }
    }
    function entry(i2) {
      let c = 0, to = 0, k = 0;
      c = (i2 & 255) >>> 0 << 24 >>> 0;
      to = Math.imul((i2 >> 8) + 1 | 0, 8);
      for (k = 0; k < to; k += 1) {
        c = (c & 2147483648) >>> 0 !== 0 ? (c << 1 >>> 0 ^ 79764919) >>> 0 : c << 1 >>> 0;
      }
      return c;
    }
    function peek(w, w_length, p) {
      let i2 = 0, s = 0, once = 0;
      i2 = p >> 5;
      s = p & 31;
      if (!(i2 >>> 0 < w_length)) throw $stop("place", 43);
      once = i2 + 1 | 0;
      if (!(once >>> 0 < w_length)) throw $stop("place", 43);
      return (w[i2] << (s >>> 0) >>> 0 | w[once] >>> 1 >>> ((31 - s | 0) >>> 0)) >>> 0;
    }
    function bits(w, w_length, k) {
      let peek$1 = 0, v = 0, p = 0, i2 = 0, s = 0, once = 0, once$1 = 0;
      once$1 = at2 + k | 0;
      if (once$1 > limit) {
        throw $fail("bzip2: unexpected end of data");
      }
      p = at2;
      i2 = p >> 5;
      s = p & 31;
      if (!(i2 >>> 0 < w_length)) throw $stop("place", 43);
      once = i2 + 1 | 0;
      if (!(once >>> 0 < w_length)) throw $stop("place", 43);
      peek$1 = (w[i2] << (s >>> 0) >>> 0 | w[once] >>> 1 >>> ((31 - s | 0) >>> 0)) >>> 0;
      v = peek$1 >>> ((32 - k | 0) >>> 0) | 0;
      at2 = once$1;
      return v;
    }
    function build(lengths, lengths_length, eob, fast, fast_length, lim, lim_length, base2, base_length, perm, perm_length) {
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
        base2[len] = p - code | 0;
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
          c$1 = place - base2[len$1] | 0;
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
    function slow(x, lim, lim_length, base2, base_length, perm, perm_length) {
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
          once$1 = c + base2[len] | 0;
          if (!(once$1 >>> 0 < perm_length)) throw $stop("place", 96);
          return Math.imul(perm[once$1], 32) + len | 0;
        }
      }
      return 0;
    }
    function codes(w, w_length, eob, fast, fast_length, lim, lim_length, base2, base_length, perm, perm_length, syms, syms_length) {
      let p = 0, k = 0, peek$1 = 0, x = 0, e = 0, slow$1 = 0, p$1 = 0, i2 = 0, s = 0, once = 0, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = 0, once$5 = 0, once$6 = 0, still = null, still$1 = null, still$2 = null;
      p = at2;
      k = 0;
      still = lim;
      still$1 = base2;
      still$2 = perm;
      L0: for (; ; ) {
        if (k >= 50) {
          break L0;
        }
        p$1 = p;
        i2 = p$1 >> 5;
        s = p$1 & 31;
        if (!(i2 >>> 0 < w_length)) throw $stop("place", 43);
        once = i2 + 1 | 0;
        if (!(once >>> 0 < w_length)) throw $stop("place", 43);
        peek$1 = (w[i2] << (s >>> 0) >>> 0 | w[once] >>> 1 >>> ((31 - s | 0) >>> 0)) >>> 0;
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
      at2 = p;
    }
    function careful(w, w_length, count, selectors, selectors_length, eob, size2, lims, lims_length, bases, bases_length, perms, perms_length) {
      let many2 = 0, r = 0, b = 0, s = 0, g = 0, from = 0, to$1 = 0, lim_size = 0, base_size = 0, from$2 = 0, to$3 = 0, perm_size = 0, k = 0, len = 0, bits$1 = 0, code = 0, bits$2 = 0, sym = 0, still = false, still$1 = false, once = 0, once$1 = 0, once$2 = 0, still$2 = null, still$3 = 0, still$4 = null, once$3 = false;
      many2 = 0;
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
            if (r > size2) {
              throw $fail("bzip2: run too long");
            }
            b = b << 1;
          } else {
            once$2 = many2 + r | 0;
            if (once$2 > size2) {
              throw $fail("bzip2: block overflow");
            }
            many2 = once$2;
            r = 0;
            b = 1;
            if (sym === eob) {
              return;
            }
            if (many2 >= size2) {
              throw $fail("bzip2: block overflow");
            }
            many2 = many2 + 1 | 0;
          }
        }
      }
      throw $fail("bzip2: ran out of selectors");
    }
    function moves(syms, syms_length, eob, size2, front, front_length, count, count_length, last2, last_length) {
      let m = 0, r = 0, b = 0, done = false, to = 0, k = 0, s = 0, more = 0, v = 0, j = 0, i2 = 0, front$1 = 0, still = 0, still$1 = false, still$2 = 0, once = 0, k$ = 0;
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
          if (r > size2 ? true : (m + more | 0) > size2) {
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
            last2[m + j | 0] = still;
          }
          m = m + more | 0;
        } else {
          r = 0;
          b = 1;
          if (s === eob) {
            done = true;
            break L0;
          }
          if (m >= size2) {
            odd = true;
            break L0;
          }
          i2 = s + -1 | 0;
          if (!(i2 >>> 0 < front_length)) throw $stop("place", 210);
          k$ = i2;
          front$1 = front[k$];
          if (k$ - 0 > 24) front.copyWithin(0 + 1, 0, k$);
          else for (; k$ > 0; k$--) front[k$] = front[k$ - 1];
          front[0] = front$1;
          if (!(front$1 >>> 0 < count_length)) throw $stop("place", 211);
          count[front$1] = count[front$1] + 1 | 0;
          if (!(m >>> 0 < last_length)) throw $stop("place", 212);
          last2[m] = front$1 & 255;
          m = m + 1 | 0;
        }
      }
      n = m;
      run = r;
      bit = b;
      return done;
    }
    function links(last2, last_length, count, count_length, tt, tt_length) {
      let sum = 0, i2 = 0, c = 0, i$1 = 0, b = 0, j = 0;
      sum = 0;
      if (!(255 < count_length)) throw $stop("place", 225);
      for (i2 = 0; i2 < 256; i2 += 1) {
        c = count[i2];
        count[i2] = sum;
        sum = sum + c | 0;
      }
      for (i$1 = 0; i$1 < last_length; i$1 += 1) {
        b = last2[i$1];
        if (!(b >>> 0 < count_length)) throw $stop("place", 231);
        j = count[b];
        count[b] = j + 1 | 0;
        if (!(j >>> 0 < tt_length)) throw $stop("place", 233);
        tt[j] = (i$1 >>> 0 << 8 >>> 0 | b >>> 0) >>> 0;
      }
    }
    function change(k, p, here, size2, origin, step2, many2, who, who_length, from, from_length, len, len_length, next2, next_length) {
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
          either = many2;
        } else {
          if (!(step2 !== 0)) throw $stop("zero", 247);
          either = p / step2 | 0;
        }
        next2[s] = either;
      }
      L0: for (; ; ) {
        if (turn2 > many2) {
          break L0;
        }
        j = turn2;
        turn2 = turn2 + 1 | 0;
        once$1 = j === 0;
        at_ = once$1 ? origin : Math.imul(j + -1 | 0, step2);
        if (!(j > 0 ? at_ === origin : false)) {
          id = once$1 ? many2 : j + -1 | 0;
          if (!once) throw $stop("place", 255);
          who[k] = id;
          if (!(id >>> 0 < from_length)) throw $stop("place", 256);
          from[id] = here;
          return at_;
        }
      }
      who[k] = -1;
      busy = busy + -1 | 0;
      return size2;
    }
    function walk(tt, tt_length, origin, step2, many2, buf, buf_length, from, from_length, len, len_length, next2, next_length) {
      let size2 = 0, j = 0, who = null, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, p0 = 0, p1 = 0, p2 = 0, p3 = 0, p4 = 0, p5 = 0, i2 = 0, e0 = 0, e1 = 0, e2 = 0, e3 = 0, e4 = 0, e5 = 0, change$1 = 0, change$2 = 0, change$3 = 0, change$4 = 0, change$5 = 0, change$6 = 0, once = 0, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = 0, once$5 = 0, still = null, still$1 = null, still$2 = null, still$3 = null;
      size2 = tt_length + -1 | 0;
      for (j = 0; j < many2; j += 1) {
        once = Math.imul(j, step2);
        if (!(once >>> 0 < tt_length)) throw $stop("place", 268);
        tt[once] = (tt[once] | 2147483648) >>> 0;
      }
      if (!(origin >>> 0 < tt_length)) throw $stop("place", 269);
      tt[origin] = (tt[origin] | 2147483648) >>> 0;
      if (!(size2 >>> 0 < tt_length)) throw $stop("place", 270);
      tt[size2] = size2 >>> 0 << 8 >>> 0;
      turn2 = 0;
      busy = 6;
      if (!(6 >= 0 && 6 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 273);
      who = new Int32Array(6);
      who.fill(-1, 0, 6);
      b1 = size2 + 1 | 0;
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
      i2 = 0;
      still = who;
      still$1 = from;
      still$2 = len;
      still$3 = next2;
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
            change$1 = change(0, p0, i2, size2, origin, step2, many2, still, 6, still$1, from_length, still$2, len_length, still$3, next_length);
            p0 = change$1;
            if (!(p0 >>> 0 < tt_length)) throw $stop("place", 297);
            e0 = tt[p0];
          }
          if (e1 >= 2147483648) {
            change$2 = change(1, p1, b1 + i2 | 0, size2, origin, step2, many2, still, 6, still$1, from_length, still$2, len_length, still$3, next_length);
            p1 = change$2;
            if (!(p1 >>> 0 < tt_length)) throw $stop("place", 301);
            e1 = tt[p1];
          }
          if (e2 >= 2147483648) {
            change$3 = change(2, p2, b2 + i2 | 0, size2, origin, step2, many2, still, 6, still$1, from_length, still$2, len_length, still$3, next_length);
            p2 = change$3;
            if (!(p2 >>> 0 < tt_length)) throw $stop("place", 305);
            e2 = tt[p2];
          }
          if (e3 >= 2147483648) {
            change$4 = change(3, p3, b3 + i2 | 0, size2, origin, step2, many2, still, 6, still$1, from_length, still$2, len_length, still$3, next_length);
            p3 = change$4;
            if (!(p3 >>> 0 < tt_length)) throw $stop("place", 309);
            e3 = tt[p3];
          }
          if (e4 >= 2147483648) {
            change$5 = change(4, p4, b4 + i2 | 0, size2, origin, step2, many2, still, 6, still$1, from_length, still$2, len_length, still$3, next_length);
            p4 = change$5;
            if (!(p4 >>> 0 < tt_length)) throw $stop("place", 313);
            e4 = tt[p4];
          }
          if (e5 >= 2147483648) {
            change$6 = change(5, p5, b5 + i2 | 0, size2, origin, step2, many2, still, 6, still$1, from_length, still$2, len_length, still$3, next_length);
            p5 = change$6;
            if (!(p5 >>> 0 < tt_length)) throw $stop("place", 317);
            e5 = tt[p5];
          }
          if (busy === 0) {
            return;
          }
        }
        if (!(i2 >>> 0 < buf_length)) throw $stop("place", 321);
        buf[i2] = (e0 | 0) & 255;
        once$1 = b1 + i2 | 0;
        if (!(once$1 >>> 0 < buf_length)) throw $stop("place", 322);
        buf[once$1] = (e1 | 0) & 255;
        once$2 = b2 + i2 | 0;
        if (!(once$2 >>> 0 < buf_length)) throw $stop("place", 323);
        buf[once$2] = (e2 | 0) & 255;
        once$3 = b3 + i2 | 0;
        if (!(once$3 >>> 0 < buf_length)) throw $stop("place", 324);
        buf[once$3] = (e3 | 0) & 255;
        once$4 = b4 + i2 | 0;
        if (!(once$4 >>> 0 < buf_length)) throw $stop("place", 325);
        buf[once$4] = (e4 | 0) & 255;
        once$5 = b5 + i2 | 0;
        if (!(once$5 >>> 0 < buf_length)) throw $stop("place", 326);
        buf[once$5] = (e5 | 0) & 255;
        p0 = (e0 >>> 8 | 0) & 8388607;
        p1 = (e1 >>> 8 | 0) & 8388607;
        p2 = (e2 >>> 8 | 0) & 8388607;
        p3 = (e3 >>> 8 | 0) & 8388607;
        p4 = (e4 >>> 8 | 0) & 8388607;
        p5 = (e5 >>> 8 | 0) & 8388607;
        i2 = i2 + 1 | 0;
      }
    }
    function expand(part, part_length, to, to_length, start2) {
      let w = 0, last2 = 0, s = 0, i2 = 0, b = 0, v = 0, from = 0, once = 0;
      w = start2;
      last2 = lastb;
      s = same;
      for (i2 = 0; i2 < part_length; i2 += 1) {
        b = part[i2];
        if (s === 4) {
          once = w + b | 0;
          if (once > to_length) {
            return -1;
          }
          v = last2 & 255;
          from = w;
          if (!(from >>> 0 <= once >>> 0)) throw $stop("place", 350);
          if (!(once >>> 0 <= to_length >>> 0)) throw $stop("place", 350);
          to.fill(v, from, from + (once - from | 0) | 0);
          w = once;
          s = 0;
          last2 = -1;
        } else {
          if (w >= to_length) {
            return -1;
          }
          if (!(w >>> 0 < to_length)) throw $stop("place", 357);
          to[w] = b & 255;
          w = w + 1 | 0;
          s = b === last2 ? s + 1 | 0 : 1;
          last2 = b;
        }
      }
      lastb = last2;
      same = s;
      return w;
    }
    function crc(a, a_length) {
      let c = 0, whole = 0, i2 = 0, i$1 = 0, once = false;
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
      for (i2 = 0; i2 < whole; i2 += 8) {
        c = (((((((CRC[((c >>> 24 | 0) ^ a[i2]) + 1792 | 0] ^ CRC[(((c >>> 16 & 255) >>> 0 | 0) ^ a[i2 + 1 | 0]) + 1536 | 0]) >>> 0 ^ CRC[(((c >>> 8 & 255) >>> 0 | 0) ^ a[i2 + 2 | 0]) + 1280 | 0]) >>> 0 ^ CRC[(((c & 255) >>> 0 | 0) ^ a[i2 + 3 | 0]) + 1024 | 0]) >>> 0 ^ CRC[a[i2 + 4 | 0] + 768 | 0]) >>> 0 ^ CRC[a[i2 + 5 | 0] + 512 | 0]) >>> 0 ^ CRC[a[i2 + 6 | 0] + 256 | 0]) >>> 0 ^ CRC[a[i2 + 7 | 0]]) >>> 0;
      }
      if (!(whole >= a_length || whole >= 0)) throw $stop("place", 373);
      for (i$1 = whole; i$1 < a_length; i$1 += 1) {
        c = (c << 8 >>> 0 ^ CRC[(c >>> 24 | 0) ^ a[i$1]]) >>> 0;
      }
      return (c ^ 4294967295) >>> 0;
    }
    function undo(last2, last_length, count, count_length, origin, to, to_length, start2) {
      let tt_size = 0, tt = null, many2 = 0, either = 0, step2 = 0, buf_size = 0, buf = null, from = null, len = null, next2 = null, left = 0, s = 0, w = 0, k = 0, from$1 = 0, to$1 = 0, expand$1 = 0, still = null;
      tt_size = last_length + 1 | 0;
      if (!(tt_size >= 0 && tt_size * Uint32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 380);
      tt = new Uint32Array(tt_size);
      links(last2, last_length, count, count_length, tt, tt_size);
      many2 = Math.min(64, last_length / 128 | 0);
      if (many2 > 0) {
        if (!(many2 !== 0)) throw $stop("zero", 383);
        either = last_length / many2 | 0;
      } else {
        either = 1;
      }
      step2 = either;
      buf_size = Math.imul(tt_size, 6);
      if (!(buf_size >= 0 && buf_size * Uint8Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 384);
      buf = new Uint8Array(buf_size);
      if (!(65 >= 0 && 65 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 385);
      from = new Int32Array(65);
      if (!(65 >= 0 && 65 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 386);
      len = new Int32Array(65);
      if (!(65 >= 0 && 65 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 387);
      next2 = new Int32Array(65);
      walk(tt, tt_size, origin, step2, many2, buf, buf_size, from, 65, len, 65, next2, 65);
      lastb = -1;
      same = 0;
      left = last_length;
      s = many2;
      w = start2;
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
        s = next2[s];
      }
      return w;
    }
    function block(w, w_length, size2, last2, last_length, to, to_length, start2) {
      let bits$1 = 0, bits$2 = 0, expected = 0, bits$3 = 0, bits$4 = 0, bits$5 = 0, front = null, total = 0, i2 = 0, bits$6 = 0, j = 0, eob = 0, bits$7 = 0, bits$8 = 0, selectors = null, order = null, i$1 = 0, i$2 = 0, j$1 = 0, bits$9 = 0, v = 0, to$2 = 0, k = 0, lengths = null, fast = null, lim = null, base2 = null, perm = null, g = 0, bits$10 = 0, len = 0, to$4 = 0, s = 0, bits$11 = 0, bits$12 = 0, from = 0, to$6 = 0, from$1 = 0, to$7 = 0, from$3 = 0, to$9 = 0, count = null, syms = null, here = 0, done = false, i$3 = 0, g$1 = 0, from$4 = 0, to$11 = 0, from$5 = 0, to$12 = 0, from$7 = 0, to$14 = 0, moves$1 = false, to$15 = 0, undo$1 = 0, crc$1 = 0, still = 0, still$1 = 0, still$2 = false, still$3 = false, once = 0, once$1 = 0, once$2 = 0, once$3 = 0, still$5 = null, still$6 = null, still$7 = null, still$8 = null, still$9 = null, still$10 = null, still$11 = null, still$12 = null, still$13 = null, still$14 = null, once$4 = false, once$5 = false, once$6 = 0, once$7 = false, once$8 = false, once$9 = 0;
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
      for (i2 = 0; i2 < 16; i2 += 1) {
        if ((bits$5 & 32768 >> i2) !== 0) {
          bits$6 = bits(still$5, w_length, 16);
          still = Math.imul(i2, 16);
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
      base2 = new Int32Array(132);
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
        build(still$9, to$4, eob, fast.subarray(from), to$6 - from | 0, lim.subarray(from$1), once$6 = to$7 - from$1 | 0, base2.subarray(from$1), once$6, perm.subarray(from$3), to$9 - from$3 | 0);
      }
      if (!(256 >= 0 && 256 * Int32Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 459);
      count = new Int32Array(256);
      if (!(52 >= 0 && 52 * Uint16Array.BYTES_PER_ELEMENT <= 1073741824)) throw $stop("size", 460);
      syms = new Uint16Array(52);
      here = at2;
      n = 0;
      run = 0;
      bit = 1;
      odd = false;
      done = false;
      still$10 = w;
      still$11 = syms;
      still$12 = front;
      still$13 = count;
      still$14 = last2;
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
        codes(still$10, w_length, eob, fast.subarray(from$4), to$11 - from$4 | 0, lim.subarray(from$5), once$9 = to$12 - from$5 | 0, base2.subarray(from$5), once$9, perm.subarray(from$7), to$14 - from$7 | 0, still$11, 52);
        if (odd ? true : at2 > limit) {
          break L18;
        }
        moves$1 = moves(still$11, 52, eob, size2, still$12, 256, still$13, 256, still$14, last_length);
        done = moves$1;
        if (done ? true : odd) {
          break L18;
        }
      }
      if (!done) {
        at2 = here;
        careful(w, w_length, bits$8, selectors, bits$8, eob, size2, lim, 132, base2, 132, perm, 1548);
      }
      if (bits$4 >= n) {
        throw $fail("bzip2: bad origin pointer");
      }
      to$15 = n;
      if (!(to$15 >>> 0 <= last_length >>> 0)) throw $stop("place", 479);
      undo$1 = undo(last2, to$15, count, 256, bits$4, to, to_length, start2);
      if (undo$1 < 0) {
        return -1;
      }
      if (!(start2 >>> 0 <= undo$1 >>> 0)) throw $stop("place", 481);
      if (!(undo$1 >>> 0 <= to_length >>> 0)) throw $stop("place", 481);
      crc$1 = crc(to.subarray(start2), undo$1 - start2 | 0);
      if (crc$1 !== expected) {
        throw $fail("bzip2: block CRC mismatch (corrupted data)");
      }
      return undo$1;
    }
    function unpack2(src, src_length, to, to_length) {
      let w_size = 0, w = null, i2 = 0, from = 0, i$1 = 0, last2 = null, streams = 0, end = 0, bits$1 = 0, bits$2 = 0, bits$3 = 0, either = false, bits$4 = 0, level = 0, bits$5 = 0, bits$6 = 0, block$1 = 0, bits$7 = 0, bits$8 = 0, still = 0, once = 0, once$1 = false, once$2 = 0, once$3 = 0, still$1 = null, still$2 = null, still$3 = null, still$4 = null;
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
      for (i2 = 0; i2 < once; i2++) {
        once$2 = Math.imul(i2, 4);
        w[i2] = (((src[once$2] >>> 0 << 24 >>> 0 | src[once$2 + 1 | 0] >>> 0 << 16 >>> 0) >>> 0 | src[once$2 + 2 | 0] >>> 0 << 8 >>> 0) >>> 0 | src[once$2 + 3 | 0] >>> 0) >>> 0;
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
      last2 = new Uint8Array(9e5);
      streams = 0;
      end = 0;
      still$4 = w;
      still$1 = w;
      still$2 = last2;
      still$3 = to;
      L3: for (; ; ) {
        if (at2 >= limit) {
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
              at2 = (at2 + 7 | 0) & -8;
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
  for (let size2 = Math.min(most, Math.max(ROOM, Math.min(sizeHint, MOST_HINTED))); ; size2 = Math.min(most, size2 * 4)) {
    const out = bzip2.run((stormy2) => {
      const to = stormy2.room(Uint8Array, size2);
      const used = stormy2.unpack(data, to);
      return used < 0 ? null : to.array.slice(0, used);
    });
    if (out) return out;
    if (size2 >= most) throw new Error("bzip2: unpacks to too much");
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
  const v = { site: str(file, 20, 4), time: (fv.getUint32(12) - 1) * 864e5 + fv.getUint32(16), lat: 0, lon: 0, h: 0, vcp: 0, cuts: [], bad: 0, ms: { bz: 0, rest: 0 } };
  let angles = [];
  const by = /* @__PURE__ */ new Map();
  let tb = 0;
  const t002 = performance.now();
  for (let pos = 24; pos + 4 <= file.length; ) {
    const size2 = Math.abs(fv.getInt32(pos));
    pos += 4;
    if (!size2 || pos + size2 > file.length) break;
    const t0 = performance.now();
    const rec = unpack2(file.subarray(pos, pos + size2));
    tb += performance.now() - t0;
    pos += size2;
    if (!rec) {
      v.bad++;
      continue;
    }
    const dv = new DataView(rec.buffer, rec.byteOffset, rec.byteLength);
    for (let p = 0; p + 28 <= rec.length; ) {
      const hw = dv.getUint16(p + 12), type = hw ? rec[p + 15] : 0;
      let step2 = 2432;
      if (hw === 65535) step2 = (dv.getUint16(p + 24) << 16 | dv.getUint16(p + 26)) + 12;
      else if (hw && (type === 31 || type === 29)) step2 = 12 + 2 * hw;
      const o = p + 28;
      if (type === 5 && !angles.length) {
        const n = dv.getUint16(o + 6);
        v.vcp = dv.getUint16(o + 4);
        for (let i2 = 0; i2 < n && i2 < 40; i2++) angles.push(Math.round(dv.getUint16(o + 22 + i2 * 46) * 36e3 / 65536) / 100);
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
          const ptr = dv.getUint32(o + 32 + b * 4), q2 = o + ptr;
          if (!ptr || q2 + 28 > rec.length) continue;
          const name = str(rec, q2 + 1, 3);
          if (name === "VOL" && !v.lat) {
            v.lat = dv.getFloat32(q2 + 8);
            v.lon = dv.getFloat32(q2 + 12);
            v.h = (dv.getInt16(q2 + 16) + dv.getUint16(q2 + 18)) / 1e3;
          } else if (name === "RAD") c.nyq = dv.getInt16(q2 + 16) / 100;
          else if (want.includes(name)) {
            const k = NAMES2[name], ng = dv.getUint16(q2 + 8), bits = rec[q2 + 19];
            if (bits !== 8 || !ng || ng > 2048 || q2 + 28 + ng > rec.length) {
              v.bad++;
              continue;
            }
            const l = c[k] ??= { first: dv.getUint16(q2 + 10) / 1e3, gate: dv.getUint16(q2 + 12) / 1e3, ng, scale: dv.getFloat32(q2 + 20), offset: dv.getFloat32(q2 + 24), data: new Uint8Array(c.rows * ng) };
            l.data.set(rec.subarray(q2 + 28, q2 + 28 + Math.min(ng, l.ng)), row * l.ng);
          }
        }
      }
      p += Math.max(28, step2);
    }
  }
  for (const { cut, seen } of by.values()) for (let r = 0; r < cut.rows; r++) if (!seen[r]) {
    const n = seen[(r + 1) % cut.rows] ? (r + 1) % cut.rows : seen[(r + cut.rows - 1) % cut.rows] ? (r + cut.rows - 1) % cut.rows : -1;
    if (n >= 0) for (const k of ["ref", "rho", "vel", "zdr"]) {
      const l = cut[k];
      if (l) l.data.copyWithin(r * l.ng, n * l.ng, (n + 1) * l.ng);
    }
  }
  v.cuts = [...by.values()].map((x) => x.cut);
  v.ms = { bz: tb, rest: performance.now() - t002 - tb };
  return v;
}

// pack.ts
var KE = 4 / 3 * 6371;
var LIN = new Float64Array(256);
for (let i2 = 2; i2 < 256; i2++) LIN[i2] = 10 ** ((i2 / 2 - 33) / 10);
var height = (r, el2, h0) => Math.sqrt(r * r + KE * KE + 2 * r * KE * Math.sin(el2 * Math.PI / 180)) - KE + h0;
function pack(v, o) {
  const pick = /* @__PURE__ */ new Map();
  for (const c of v.cuts) {
    if (!c.ref) continue;
    const k = Math.round(c.el * 10), p2 = pick.get(k);
    if (!p2 || !!c.rho >= !!p2.rho && c.t >= p2.t || c.rho && !p2.rho) pick.set(k, c);
  }
  const cuts = [...pick.values()].sort((a, b) => a.el - b.el), n = cuts.length;
  const p = { site: v.site, time: v.time, lat: v.lat, lon: v.lon, h: v.h, dr: o.dr, reach: o.reach, el: new Float64Array(n), at: new Float64Array(n), rows: new Int32Array(n), gates: new Int32Array(n), off: new Int32Array(n), data: new Uint8Array(0) };
  const parts = [];
  let off = 0;
  cuts.forEach((c, t) => {
    const ref = c.ref, rho = c.rho;
    const rows = c.rows === 720 && o.fine ? 720 : 360, k = c.rows / rows;
    let ng = Math.min(Math.ceil(o.reach / o.dr), Math.ceil((ref.first + ref.ng * ref.gate) / o.dr));
    while (ng > 1 && height((ng - 1) * o.dr, c.el, v.h) > o.top) ng--;
    const per = Math.round(o.dr / ref.gate), g0 = Math.round(ref.first / ref.gate) - 0;
    const out = new Uint8Array(rows * ng), like = new Float32Array(rows * ng).fill(-1);
    const rowZ = new Float64Array(ng), rowN = new Int32Array(ng), rowR = new Float64Array(ng), rowC = new Int32Array(ng);
    for (let r = 0; r < rows; r++) {
      rowZ.fill(0);
      rowN.fill(0);
      rowR.fill(0);
      rowC.fill(0);
      for (let q2 = 0; q2 < k; q2++) {
        const a = (r * k + q2) * ref.ng, end = Math.min(ref.ng, ng * per - g0), b = (r * k + q2) * (rho?.ng ?? 0), rn = rho && rho.gate === ref.gate && rho.first === ref.first ? rho.ng : 0;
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
    if (o.clean !== false && rho) sweepClean(out, like, rows, ng, c.el, v.h, o.dr);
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
function sweepClean(out, like, rows, ng, el2, h0, dr2) {
  let end = ng;
  while (end > 1 && height((end - 1) * dr2, el2, 0) > 5) end--;
  const drop = new Uint8Array(rows * end);
  for (let r = 0; r < rows; r++) for (let j = 0; j < end; j++) {
    const i2 = r * ng + j;
    if (!out[i2]) continue;
    let s = 0, n = 0;
    for (let a = -1; a <= 1; a++) {
      const q2 = (r + a + rows) % rows * ng;
      for (let b = Math.max(0, j - 1); b <= Math.min(ng - 1, j + 1); b++) {
        const y = like[q2 + b];
        if (y >= 0) {
          s += y;
          n++;
        }
      }
    }
    if (n && s / n < 0.9 && out[i2] < 146) drop[r * end + j] = 1;
  }
  for (let r = 0; r < rows; r++) for (let j = 0; j < end; j++) if (drop[r * end + j]) out[r * ng + j] = 0;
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
    function echo(gate, gate_length, data, data_length, off, off_length, gates, gates_length, fine, fine_length, g, t, d2) {
      let j = 0, row = 0, x = 0, once = 0;
      if (!(g >>> 0 < gate_length)) throw $stop("place", 9);
      j = gate[g];
      if (j < 0) {
        return 0;
      }
      if (!(t >>> 0 < fine_length)) throw $stop("place", 10);
      row = fine[t] !== 0 ? d2 : d2 >> 1;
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
    function places(rows, cols, m, north, step2, dr2, least, lat, sl, sl_length, cl, cl_length, n, start2, column, column_length, dist, dist_length, dir, dir_length, wet, wet_length) {
      let s1 = 0, c12 = 0, cells = 0, y = 0, la = 0, c2 = 0, a = 0, b = 0, from = 0, s = 0, x = 0, east = 0, up = 0, q2 = 0, i2 = 0, ea = 0, ua = 0, r0 = 0, z = 0, r1 = 0, r2 = 0, r3 = 0, r4 = 0, x$1 = 0, i$1 = 0, still$1 = 0, still$2 = false, still$3 = false, still$5 = 0, still$6 = 0, still$7 = 0, once = 0, once$1 = 0, once$2 = false, once$3 = 0, once$4 = false, once$5 = 0, once$6 = 0, once$7 = 0, once$8 = 0, once$9 = 0, once$10 = 0, once$11 = 0, once$12 = 0;
      once = lat * 0.017453292519943295;
      s1 = Math.sin(once);
      c12 = Math.cos(once);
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
        a = c12 * Math.sin(la);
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
          q2 = east * east + up * up;
          i2 = $i32(Math.floor(6371 * Math.sqrt(q2) * (1 + q2 / 6) / dr2));
          ea = Math.abs(east);
          ua = Math.abs(up);
          r0 = Math.min(ea, ua) / (Math.max(ea, ua) + 1e-12);
          z = r0 * r0;
          r1 = r0 * (0.99997726 + z * (-0.33262347 + z * (0.19354346 + z * (-0.11643287 + z * (0.05265332 + z * -0.0117212)))));
          r2 = ea > ua ? 1.5707963267948966 - r1 : r1;
          r3 = up < 0 ? 3.141592653589793 - r2 : r2;
          r4 = east < 0 ? 6.283185307179586 - r3 : r3;
          once$8 = from + x | 0;
          dist[once$8] = i2 >= n ? -1 : i2;
          dir[once$8] = Math.min(719, $i32(Math.floor(r4 * 114.59155902616465)));
        }
        for (x$1 = 0; x$1 < cols; x$1 += 1) {
          once$10 = from + x$1 | 0;
          i$1 = dist[once$10];
          if (i$1 >= 0) {
            if (!(once$10 >>> 0 < dir_length)) throw $stop("place", 47);
            once$11 = (start2 + Math.imul(dir[once$10] >> 1, n) | 0) + i$1 | 0;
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
    function join2(rows, cols, north, west, step2, dr2, least, pick, pick_length, lat, lat_length, sl, sl_length, cl, cl_length, n, n_length, tilts, tilts_length, one2, one_length, two, two_length, three, three_length, tilt, tilt_length, wgt, wgt_length, k02, k0_length, k1, k1_length, seg, seg_length, gate, gate_length, part, part_length, column, column_length, off, off_length, gates, gates_length, fine, fine_length, data, data_length, env_north, env_west, env_step, zero, zero_rows, zero_cols, cold, cold_rows, cold_cols, comp, comp_length, tops, tops_length, shi, shi_length, vil, vil_length) {
      let cells = 0, dist_size = 0, dist = null, dir = null, wet = null, sum_ = null, wt = null, v = null, m = 0, r = 0, c = 0, m$1 = 0, i2 = 0, r$1 = 0, at2 = 0, a = 0, z = 0, w = 0, d2 = 0, count = 0, g0 = 0, s0 = 0, t0 = 0, p0 = 0, echo$1 = 0, lo = 0, t = 0, hi = 0, echo$2 = 0, more = 0, from = 0, to$4 = 0, k = 0, best = 0, run = 0, k$1 = 0, either = 0, q2 = 0, h = 0, th = 0, k$2 = 0, u = 0, either$1 = 0, more$1 = 0, s = 0, k$3 = 0, la = 0, ln = 0, ey = 0, ex = 0, h0 = 0, h2 = 0, s$1 = 0, k$4 = 0, q$1 = 0, z$1 = 0, warm = 0, strong = 0, still = 0, still$2 = 0, still$3 = 0, still$4 = 0, still$5 = 0, still$6 = 0, still$8 = 0, still$9 = 0, still$10 = 0, still$11 = 0, still$12 = false, still$13 = 0, still$14 = 0, once = 0, once$1 = 0, once$2 = 0, once$3 = 0, once$4 = 0, once$5 = false, once$6 = 0, once$7 = 0, once$8 = 0, once$9 = 0, once$10 = 0, still$15 = null, still$16 = null, still$17 = null, still$18 = null, still$19 = null, still$20 = null, still$21 = null, still$22 = null, still$23 = null, still$24 = null, still$25 = null, still$26 = null, still$27 = null, still$28 = null, still$29 = null, still$30 = null, still$31 = null, still$32 = null, once$11 = false;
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
        places(rows, cols, m, north, step2, dr2, still, lat[r], still$15, sl_length, still$16, cl_length, n[r], Math.imul(one2[r], 360), still$17, column_length, still$18, dist_size, still$19, dist_size, still$20, cells);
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
            i2 = dist[once];
            if (i2 >= 0) {
              r$1 = pick[m$1];
              if (!(r$1 >>> 0 < one_length)) throw $stop("place", 73);
              at2 = one2[r$1] + i2 | 0;
              if (!(at2 >>> 0 < k0_length)) throw $stop("place", 74);
              a = k02[at2];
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
                d2 = dir[once];
                if (!(r$1 >>> 0 < n_length)) throw $stop("place", 81);
                once$2 = (Math.imul(one2[r$1], 360) + Math.imul(d2 >> 1, n[r$1]) | 0) + i2 | 0;
                if (!(once$2 >>> 0 < column_length)) throw $stop("place", 81);
                if (column[once$2] !== 0) {
                  if (!(r$1 >>> 0 < tilts_length)) throw $stop("place", 82);
                  count = tilts[r$1];
                  if (!(r$1 >>> 0 < two_length)) throw $stop("place", 83);
                  g0 = two[r$1] + Math.imul(i2, count) | 0;
                  if (!(r$1 >>> 0 < three_length)) throw $stop("place", 84);
                  s0 = three[r$1] + Math.imul(i2, count + 1 | 0) | 0;
                  if (!(r$1 >>> 0 < tilt_length)) throw $stop("place", 85);
                  t0 = tilt[r$1];
                  p0 = Math.imul(at2, 40);
                  echo$1 = echo(still$26, gate_length, still$27, data_length, still$28, off_length, still$29, gates_length, still$30, fine_length, g0, t0, d2);
                  lo = echo$1;
                  still$2 = g0 + 1 | 0;
                  still$3 = t0 + 1 | 0;
                  still$4 = s0 + 1 | 0;
                  still$5 = p0;
                  for (t = 0; t < count; t += 1) {
                    hi = lo;
                    if ((t + 1 | 0) < count) {
                      echo$2 = echo(still$21, gate_length, still$22, data_length, still$23, off_length, still$24, gates_length, still$25, fine_length, t + still$2 | 0, t + still$3 | 0, d2);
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
            q2 = either;
            v[k$1] = q2;
            best = Math.max(best, q2);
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
    return { $reset: reset$, join: join2 };
  }
});

// fast.ts
function tab(p, rule2) {
  const T = p.el.length, n = Math.ceil(Math.min(rule2.reach, p.reach) / p.dr), t0 = { n, T, wgt: new Float32Array(n), k0: new Uint8Array(n), k1: new Uint8Array(n), seg: new Uint8Array(n * (T + 1)), gate: new Int16Array(n * T).fill(-1), part: new Float32Array(n * K), column: new Uint8Array(360 * n), kf: new Uint8Array(n).fill(K) }, hs = new Float64Array(T), cs = Array.from(p.el, (e) => [Math.cos(e * Math.PI / 180), e * Math.PI / 180]);
  for (let i2 = 0; i2 < n; i2++) {
    const s = (i2 + 0.5) * p.dr, f2 = s / KE, half = s * 0.5 * Math.PI / 180, sf = KE * Math.sin(f2);
    let last2 = -1;
    t0.wgt[i2] = Math.exp(-((s / rule2.L) ** 2)) + 1e-6;
    for (let t = 0; t < T; t++) {
      const c = Math.cos(cs[t][1] + f2);
      hs[t] = KE * cs[t][0] / c - KE + p.h;
      const g = Math.floor(sf / c / p.dr);
      if (g < p.gates[t]) {
        t0.gate[i2 * T + t] = g;
        last2 = t;
      }
    }
    let up = 0;
    while (up <= last2 && t0.gate[i2 * T + up] >= 0) up++;
    let k = Math.max(0, Math.ceil((hs[0] - half) / DZ) - 1);
    const end = up === 0 ? k : Math.min(K, Math.floor((up === T ? hs[T - 1] + half : hs[up]) / DZ - 1e-9));
    t0.k0[i2] = k;
    t0.k1[i2] = Math.max(k, end);
    for (let t = 0; t <= T; t++) {
      t0.seg[i2 * (T + 1) + t] = Math.min(k, t0.k1[i2]);
      if (t < up) while (k < end && (t === T - 1 || (k + 1) * DZ < hs[t + 1])) {
        const z = (k + 1) * DZ;
        t0.part[i2 * K + k] = z <= hs[t] || t + 1 >= up ? 0 : (z - hs[t]) / (hs[t + 1] - hs[t]);
        k++;
      }
    }
    if (rule2.fill !== void 0 && s < 45 && up === T) {
      t0.kf[i2] = t0.k1[i2];
      for (let q2 = t0.k1[i2]; q2 < K; q2++) t0.part[i2 * K + q2] = rule2.fill * Math.max(0, (q2 + 1) * DZ - hs[T - 1]);
    }
  }
  for (let t = 0; t < T; t++) {
    const two = p.rows[t] === 720 ? 2 : 1, ng = p.gates[t];
    for (let a = 0; a < 360; a++) for (let q2 = 0; q2 < two; q2++) {
      const row = p.off[t] + (a * two + q2) * ng;
      for (let i2 = 0; i2 < n; i2++) {
        const g = t0.gate[i2 * T + t];
        if (g < 0) continue;
        const x = p.data[row + g];
        if (x > t0.column[a * n + i2]) t0.column[a * n + i2] = x;
      }
    }
  }
  return t0;
}
function lists(R2) {
  const M = R2.length, sum = (f2) => R2.reduce((a2, r) => a2 + f2(r), 0), N = sum((r) => r.t.n), G = sum((r) => r.t.n * r.t.T), S2 = sum((r) => r.t.T);
  const l = { M, lat: new Float64Array(M), lon: new Float64Array(M), n: new Int32Array(M), T: new Int32Array(M), one: new Int32Array(M), two: new Int32Array(M), three: new Int32Array(M), tilt: new Int32Array(M), wgt: new Float32Array(N), k0: new Uint8Array(N), k1: new Uint8Array(N), seg: new Uint8Array(G + N), gate: new Int16Array(G), part: new Float32Array(N * K), column: new Uint8Array(360 * N), kf: new Uint8Array(N), off: new Int32Array(S2), gates: new Int32Array(S2), fine: new Uint8Array(S2), data: new Uint8Array(sum((r) => r.p.data.length)) };
  let a = 0, g = 0, s = 0, d2 = 0;
  R2.forEach(({ p, t }, m) => {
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
    for (let q2 = 0; q2 < t.T; q2++) {
      l.off[s + q2] = d2 + p.off[q2];
      l.gates[s + q2] = p.gates[q2];
      l.fine[s + q2] = p.rows[q2] === 720 ? 1 : 0;
    }
    l.data.set(p.data, d2);
    a += t.n;
    g += t.n * t.T;
    s += t.T;
    d2 += p.data.length;
  });
  return l;
}
function plain(b, l, pick, dr2, env2, least) {
  const N = b.rows * b.cols, M = pick.length, o = { comp: new Uint8Array(N), tops: new Uint8Array(N * 4), shi: new Float32Array(N), vil: new Uint8Array(N) };
  const dist = new Int16Array(M * N), dir = new Int16Array(M * N), wet = new Uint8Array(N), R2 = Math.PI / 180, lv = 66 + 2 * least;
  for (let m = 0; m < M; m++) {
    const q0 = pick[m], s1 = Math.sin(l.lat[q0] * R2), c12 = Math.cos(l.lat[q0] * R2), sl = new Float64Array(b.cols), cl = new Float64Array(b.cols), n = l.n[q0], col = l.one[q0] * 360;
    for (let x = 0; x < b.cols; x++) {
      const d2 = (b.west + (x + 0.5) * b.step - l.lon[q0]) * R2;
      sl[x] = Math.sin(d2);
      cl[x] = Math.cos(d2);
    }
    for (let y = 0; y < b.rows; y++) {
      const la = (b.north - (y + 0.5) * b.step) * R2, s2 = Math.sin(la), c2 = Math.cos(la), a = c12 * s2, q1 = s1 * c2;
      for (let x = 0; x < b.cols; x++) {
        const X = c2 * sl[x], Y = a - q1 * cl[x], q2 = X * X + Y * Y, i2 = Math.floor(6371 * Math.sqrt(q2) * (1 + q2 / 6) / dr2), c = m * N + y * b.cols + x;
        if (i2 >= n) {
          dist[c] = -1;
          continue;
        }
        const e = turn(X, Y);
        dist[c] = i2;
        dir[c] = e;
        if (l.column[col + (e >> 1) * n + i2] >= lv) wet[y * b.cols + x] = 1;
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
      const i2 = dist[m * N + c];
      if (i2 < 0) continue;
      const r = pick[m], n = l.n[r], T = l.T[r], one2 = l.one[r] + i2, w = l.wgt[one2], d2 = dir[m * N + c];
      const a = l.k0[one2], z = l.k1[one2];
      if (a >= z) continue;
      wt[a] += w;
      wt[z] -= w;
      if (!l.column[l.one[r] * 360 + (d2 >> 1) * n + i2]) continue;
      const g0 = l.two[r] + i2 * T, s0 = l.three[r] + i2 * (T + 1), t0 = l.tilt[r], p0 = one2 * K;
      let lo = at(l, g0, t0, d2);
      for (let t = 0; t < T; t++) {
        const hi = t + 1 < T ? at(l, g0 + t + 1, t0 + t + 1, d2) : lo;
        if (lo > 0 || hi > 0) {
          const e = l.seg[s0 + t + 1];
          for (let k = l.seg[s0 + t]; k < e; k++) sum[k] += w * (lo + (hi - lo) * l.part[p0 + k]);
        }
        lo = hi;
      }
      const kf = l.kf[one2];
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
      let q2 = run > 1e-7 ? sum[k] / run : -99;
      soft[k] = 0;
      if (k >= filled && q2 === -99 && wf[k]) {
        q2 = sf[k] / wf[k];
        soft[k] = 1;
      }
      v[k] = q2;
      if (q2 > best) best = q2;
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
        const q2 = v[k], z = (k + 1) * DZ;
        if (q2 <= 40 || z <= h0) continue;
        s += (z >= h2 ? 1 : (z - h0) / (h2 - h0)) * (q2 >= 50 ? 1 : (q2 - 40) / 10) * 25e-4 * Math.exp(0.19341714781149985 * q2);
      }
      o.shi[c] = 0.1 * s;
    }
  }
  return o;
}
var at = (l, g, t, d2) => {
  const j = l.gate[g];
  if (j < 0) return 0;
  const x = l.data[l.off[t] + (l.fine[t] ? d2 : d2 >> 1) * l.gates[t] + j];
  return x > 66 ? x / 2 - 33 : 0;
};
var turn = (X, Y) => {
  const a = Math.abs(X), b = Math.abs(Y), q2 = Math.min(a, b) / (Math.max(a, b) + 1e-12), s = q2 * q2;
  let r = q2 * (0.99997726 + s * (-0.33262347 + s * (0.19354346 + s * (-0.11643287 + s * (0.05265332 + s * -0.0117212)))));
  if (a > b) r = Math.PI / 2 - r;
  if (Y < 0) r = Math.PI - r;
  if (X < 0) r = 2 * Math.PI - r;
  return Math.min(719, Math.floor(r * (360 / Math.PI)));
};
function stormy(boxes2, l, dr2, env2, least, done) {
  const R2 = Math.PI / 180;
  cube.run((s) => {
    const h = (a) => s.hold(a), H = { n: h(l.n), T: h(l.T), one: h(l.one), two: h(l.two), three: h(l.three), tilt: h(l.tilt), wgt: h(l.wgt), k0: h(l.k0), k1: h(l.k1), seg: h(l.seg), gate: h(l.gate), part: h(l.part), column: h(l.column), off: h(l.off), gates: h(l.gates), fine: h(l.fine), data: h(l.data), lat: h(l.lat), zero: h(env2.zero), m20: h(env2.m20) };
    for (const { b, pick } of boxes2) {
      const N = b.rows * b.cols, M = pick.length, o = { comp: new Uint8Array(N), tops: new Uint8Array(N * 4), shi: new Float32Array(N), vil: new Uint8Array(N) }, sl = new Float64Array(M * b.cols), cl = new Float64Array(M * b.cols);
      for (let m = 0; m < M; m++) for (let x = 0; x < b.cols; x++) {
        const d2 = (b.west + (x + 0.5) * b.step - l.lon[pick[m]]) * R2;
        sl[m * b.cols + x] = Math.sin(d2);
        cl[m * b.cols + x] = Math.cos(d2);
      }
      s.join(b.rows, b.cols, b.north, b.west, b.step, dr2, least, pick, H.lat, sl, cl, H.n, H.T, H.one, H.two, H.three, H.tilt, H.wgt, H.k0, H.k1, H.seg, H.gate, H.part, H.column, H.off, H.gates, H.fine, H.data, env2.lat0, env2.lon0, env2.step, { data: H.zero, rows: env2.rows, cols: env2.cols }, { data: H.m20, rows: env2.rows, cols: env2.cols }, o.comp, o.tops, o.shi, o.vil);
      done(b, o);
    }
  });
}

// server.ts
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { gzipSync } from "node:zlib";
var cpu = () => {
  const c = process.cpuUsage();
  return (c.user + c.system) / 1e3;
};
var rss = () => process.memoryUsage.rss() / 1e6;
var [ext, a0, min, eng] = process.argv.slice(2);
var dr = ext === "a" ? 1 : 0.5;
var k0 = ext === "a" ? 1 : 0.5;
var step = 0.01 * k0;
var size = ext === "a" ? 256 : 512;
var COLS = 7e3 / k0;
var ROWS = 3500 / k0;
var start = +a0;
var OUT = "../tmp/serve";
mkdirSync(OUT, { recursive: true });
var raw = readFileSync("../data/env_2025051703.bin");
var f = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
var env = { rows: 350, cols: 700, lat0: 55, lon0: -130, step: 0.1, zero: f.subarray(0, 245e3), m20: f.subarray(245e3) };
var rule = { ...RULE, L: 50, fill: 1 };
var list = JSON.parse(readFileSync("../data/hour.json", "utf8"));
var B = "https://unidata-nexrad-level2.s3.amazonaws.com/";
var S = { volumes: 0, broken: 0, bytes: 0, net: 0, read: 0, pack: 0, tab: 0, cycles: 0, join: 0, zip: 0, out: 0, worst: 0, late: [], most: 0, mostRss: 0 };
var now = /* @__PURE__ */ new Map();
var fresh = /* @__PURE__ */ new Set();
var boxes = [];
for (let y = 0; y < ROWS; y += size) for (let x = 0; x < COLS; x += size) boxes.push({ north: 55 - y * step, west: -130 + x * step, step, rows: Math.min(size, ROWS - y), cols: Math.min(size, COLS - x) });
var wait = (ms) => new Promise((r) => setTimeout(r, ms));
setInterval(() => {
  S.mostRss = Math.max(S.mostRss, rss());
}, 200).unref();
async function one([k, , end], clock2) {
  let b = null;
  for (let i2 = 0; i2 < 4 && !b; i2++) {
    try {
      const r = await fetch(B + k, { signal: AbortSignal.timeout(9e4) });
      if (r.ok) b = new Uint8Array(await r.arrayBuffer());
    } catch {
      await wait(1e3);
    }
  }
  if (!b) {
    S.broken++;
    return;
  }
  let t = cpu();
  try {
    const v = readVolume(b);
    S.read += cpu() - t;
    t = cpu();
    const p = pack(v, { dr, reach: 300, fine: dr < 1, top: 20 });
    S.pack += cpu() - t;
    if (!p.el.length) return;
    t = cpu();
    const s = k.split("/")[3];
    if ((now.get(s)?.at ?? 0) < end) {
      now.set(s, { p, t: tab(p, rule), at: end });
      fresh.add(s);
    }
    S.tab += cpu() - t;
    S.volumes++;
    S.bytes += b.length;
    if (clock2) S.late.push(clock2() - end);
  } catch {
    S.broken++;
  }
}
async function many(q2, n, clock2) {
  await Promise.all(Array.from({ length: n }, async () => {
    for (let x; x = q2.shift(); ) await one(x, clock2);
  }));
}
function join() {
  const c0 = cpu(), w0 = Date.now(), all = [...now.values()], todo = [];
  for (const b of boxes) {
    const R2 = inReach(b, all);
    if (R2.some((r) => fresh.has(r.p.site))) todo.push({ b, pick: Int32Array.from(R2, (r) => all.indexOf(r)) });
  }
  fresh.clear();
  const l = lists(all);
  let zip = 0;
  const done = (b, o) => {
    const u = cpu(), N = b.rows * b.cols, mesh = new Uint8Array(N), top = new Uint8Array(N);
    for (let i2 = 0; i2 < N; i2++) {
      if (o.shi[i2]) mesh[i2] = Math.min(255, Math.round(2.54 * Math.sqrt(o.shi[i2])));
      top[i2] = o.tops[i2 * 4];
    }
    const z = [o.comp, top, mesh, o.vil].map((x) => gzipSync(x, { level: 1 }));
    for (const x of z) S.out += x.length;
    const n = `${OUT}/${b.north.toFixed(2)}_${b.west.toFixed(2)}`;
    writeFileSync(n + ".new", Buffer.concat(z));
    renameSync(n + ".new", n + ".bin");
    zip += cpu() - u;
  };
  if (eng === "stormy") stormy(todo, l, dr, env, 5, done);
  else for (const { b, pick } of todo) done(b, plain(b, l, pick, dr, env, 5));
  S.zip += zip;
  S.join += cpu() - c0 - zip;
  S.cycles++;
  return Date.now() - w0;
}
var last = /* @__PURE__ */ new Map();
for (const x of list) if (x[2] <= start) last.set(x[0].split("/")[3], x);
var t00 = cpu();
var w00 = Date.now();
await many([...last.values()], 4);
var w1 = join();
console.log("filled", now.size, "radars in", ((Date.now() - w00) / 1e3).toFixed(0), "s, processor", ((cpu() - t00) / 1e3).toFixed(0), "s, memory MB", rss().toFixed(0), "first join ms", w1);
var c1 = cpu();
var base = { ...S, late: [] };
S.late = [];
var w2 = Date.now();
var clock = () => start + (Date.now() - w2) / 1e3;
var i = list.findIndex((x) => x[2] > start);
var next = start + 120;
var stop = false;
var q = [];
var pull = Array.from({ length: 4 }, async () => {
  while (!stop || q.length) {
    const x = q.shift();
    if (x) await one(x, clock);
    else await wait(200);
  }
});
while (clock() < start + +min * 60) {
  while (i < list.length && list[i][2] <= clock()) q.push(list[i++]);
  if (clock() >= next) {
    const w = join();
    S.worst = Math.max(S.worst, w);
    next += 120;
    console.log(Math.round(clock() - start), "s waiting", q.length, "volumes", S.volumes - base.volumes, "join ms", w, "memory MB", rss().toFixed(0), "most", S.mostRss.toFixed(0), "processor s", ((cpu() - c1) / 1e3).toFixed(0));
  }
  await wait(100);
}
stop = true;
await Promise.all(pull);
var el = (Date.now() - w2) / 1e3;
var late = S.late.sort((a, b) => a - b);
var d = (k) => S[k] - base[k];
var R = { map: ext === "a" ? "1 km" : "500 m", engine: eng ?? "plain", minutes: +min, volumes: d("volumes"), broken: d("broken"), inMB: d("bytes") / 1e6, processor_s: (cpu() - c1) / 1e3, of_one_core: (cpu() - c1) / 1e3 / (+min * 60), unpack_s: d("read") / 1e3, clean_s: d("pack") / 1e3, tables_s: d("tab") / 1e3, join_s: d("join") / 1e3, zip_s: d("zip") / 1e3, rest_s: 0, outMB: d("out") / 1e6, cycles: d("cycles"), worst_join_ms: S.worst, ready_after_s: [late[late.length >> 1], late[Math.floor(late.length * 0.9)]], memory_MB: S.mostRss, clock_s: el };
R.rest_s = R.processor_s - R.unpack_s - R.clean_s - R.tables_s - R.join_s - R.zip_s;
console.log(JSON.stringify(R, (_, x) => typeof x === "number" ? Math.round(x * 1e3) / 1e3 : x));
writeFileSync(`../data/server_${ext}_${eng ?? "plain"}.json`, JSON.stringify(R));
process.exit(0);
