# Stormy

Stormy is Storm Central's own small language for the heavy radar math: the few loops that go over millions of numbers. A Stormy program becomes two programs. One is WebAssembly that works on several numbers at once. The other is plain JavaScript with the same answers, for browsers that can't run the first.

```stormy
# The strongest wind in a sweep, in knots. Missing when there's no data at all.
export fn strongest(v: sweep[f32 mps?]) -> f64 kt? {
  var best = -1 mps
  for r in 0..v.radials {
    let row = v[r]
    each g in 0..v.gates {
      let speed = row[g] else skip
      best = max(best, abs(speed))
    }
  }
  if best < 0 { return missing }
  return best to kt
}
```

The language knows three things that radar code gets wrong most often:

- **Units.** `f32 mps` is a wind in meters per second. Adding knots to it is a mistake the compiler finds, and `to kt` is the only way to turn it into knots.
- **Missing data.** `?` marks a number that may not be there (below the noise, range folded, a gap between radials). It can't be used before the program says what happens then.
- **Places outside the array.** Every read and write is checked. The compiler proves most of them once in front of a loop, so this costs very little.

## Using it

Programs live in `src/lib/stormy/kernels/`. Each `name.stormy` has a `name.ts` beside it, made by the compiler and committed. In the app the compiler only runs for people's own radar layers (below), in a worker that's loaded when somebody opens one.

```bash
npm run stormy                    # compile all of them
npm run stormy nowcast            # only one
npm run stormy -- --look nowcast  # print what it makes, change nothing
```

Change the `.stormy` file, run the command, and commit both files. A test fails when they don't match.

The generated file has the types, so using it looks like this:

```ts
import { nowcast } from "@/lib/stormy/kernels/nowcast";

const [u, v] = nowcast.run((stormy) => {
  // Arrays used by many calls are copied in only once.
  const newer = { data: stormy.hold(next), rows, cols };
  const older = { data: stormy.hold(prev), rows, cols };
  return stormy.match(newer, older, 0, 0, 24, 24, 14);
});
```

- `run` gives the job its functions. **The job may run twice**: when WebAssembly fails halfway (no memory, say), it starts over in plain JavaScript. So it shouldn't change anything outside itself before the end.
- Arrays are copied in for each call, and `out` arrays are copied back after it. `hold` keeps one in for the whole job. A held `out` array comes back only with `stormy.read(held)`. For a big output, `stormy.room(Uint8Array, n)` sets aside room in the program's memory: nothing is copied but what you take with `room.array.slice(0, used)`.
- An array can't be both an input and an `out` of one call.
- A missing number is `NaN` on the TypeScript side (`-1` in whole number arrays).
- `fail "words"` in a program throws an `Error` with those words.
- `nowcast.engine()` says which of the two is used: `"wasm"` or `"js"`. `useEngine("js")` from `runtime.ts` forces one, for tests and for measuring.

## The language

A program is a list of functions, constants, tables, states and units. Each statement has its own line. `#` starts a comment, and the comment above an exported function becomes its description in TypeScript.

### Numbers

| Kind | What it is |
| --- | --- |
| `i32`, `u32` | whole numbers of 32 bits, with and without a sign; they wrap around |
| `f64`, `f32` | decimals of 64 and 32 bits |
| `bool` | `true` or `false` |
| `u8` `i8` `u16` `i16` | only inside arrays: read as `i32` |

Reading an `f32` from an array gives an `f64`, as in JavaScript, so the math is the same as in TypeScript. `f32(x)` asks for 32-bit math.

A whole number becomes a decimal by itself. The other way needs a word: `i32(x)` cuts the decimals off, after `floor(x)`, `round(x)` or as it is. `/` always gives a decimal, `//` divides whole numbers, `%` is the rest. Numbers can be written as `1_000`, `0xff`, `1e-9`. One that's too big for an `i32` can't become one by accident: `i32(0xffffffff)` takes its bits, which is -1.

`i32` and `u32` don't mix. Bits (`&` `|` `^` `~` `<<` `>>`) bind tighter than comparisons, so `x & 4 == 4` means what it looks like. `>>` keeps the sign of an `i32` and brings zeros into a `u32`.

A small array takes only what surely fits. `u8(x)` keeps the low bits, and `pixel(x)` rounds and stays from 0 to 255 like a canvas does.

### Units

```stormy
unit gate = 250 m

export fn height(g: f64 gate, tilt: f64 deg) -> f64 km {
  let range = g to km
  return range * sin(tilt to rad)
}

export fn shear(a: f64 mps, b: f64 mps, apart: f64 km) -> f64 1/s {
  return (a - b) / (apart to m)
}
```

Known units: `m` `km` `mi` `nmi` `ft`, `s` `ms` `min` `h`, `mps` `kt` `mph` `kmh`, `rad` `deg`, `dBZ` `dB` `percent` `px`. They multiply and divide (`km/h`, `m^2`, `1/s`), and a program can add its own.

- `x to kt` turns a value into another unit of the same kind. Where the bigger unit is a whole number of the smaller one it divides (`m to km` is `/ 1000`), and degrees to radians is `* (pi / 180)`, as in TypeScript.
- `x as kt` labels a plain number.
- `x as number` takes the unit off.
- A knot is 1.943844 to a meter per second, as everywhere in the app.

Units cost nothing when the program runs.

### Missing numbers

`f32?`, `f64 mps?`, `i32?` can be missing. The `?` goes last, after the unit.

```stormy
export fn settle(a: [f32 dBZ?], i: i32) -> f64 dBZ {
  let first = a[i] else 0 dBZ          # another value instead
  let next = a[i + 1] else return first  # or leave: return, skip, stop, fail
  if let third = a[i + 2] { return first + third }
  if a[i] is missing { return next }
  return first
}
```

`skip`, `stop`, `return` and `fail` after an `else` work in a `let` (and `var`), where they leave before there's a value.

`missing` is the value itself, for `return missing` or `out[i] = missing`. In decimal arrays it's kept as NaN, in whole number arrays as any number below zero, usually -1.

### Arrays, grids and sweeps

```stormy
export fn shapes(list: [f32], picture: grid[f32], wind: sweep[f32 mps?], out to: [f32]) {
  let last = list[list.length - 1]
  let row = picture[2]                  # a row, and one number: picture[y, x]
  let part = row[4..row.length]         # a part of a list
  for r in 0..wind.radials {
    let here = wind[r]
    let after = wind[wind.next[r]] else skip   # the next radial, through north
    let a = after[0] else skip
    let b = here[0] else skip
    to[r] = (a - b) as number
  }
  to[0] = last + part[0]
}
```

- `[f32]` is a list with a `length`. `grid[f32]` has `rows` and `cols`. `sweep[f32]` has `radials` and `gates`, and `next` and `prev` say which radial is beside each one, going around through north. They're missing across a gap.
- An array that's written to is marked `out`.
- `let work = new f64[n]` makes an array of zeros that's gone when the function ends. With a `?`, as in `new f64?[n]`, all of it is missing at first. Make it before the loops.
- `fill(a, 0.0)` and `copy(to, from)` do whole lists. `tofront(list, i)` takes byte `i` out of a `[u8]`, moves the ones before it up, puts it in front and gives it back (unpackers do this millions of times). `grid(list, rows, cols)` and `sweep(list, radials, gates, next, prev)` give a list rows.

### Tables and states

```stormy
const POLY: u32 = 0x04c11db7

# One number for each byte, worked out once when the program is loaded.
table CRC[i in 256]: u32 = entry(i)

fn entry(i: i32) -> u32 {
  var c = u32(i) << 24
  for k in 0..8 { c = if c & 0x80000000 != 0 { (c << 1) ^ POLY } else { c << 1 } }
  return c
}

table DAYS: u8 = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

# A state keeps its value between calls, until the job ends.
state sum: u32 = 0xffffffff

export fn add(bytes: [u8]) {
  for i in 0..bytes.length { sum = (sum << 8) ^ CRC[i32(sum >> 24) ^ bytes[i]] }
}

export fn result() -> u32 { return ~sum }
```

### Steps

```stormy
export fn steps(n: i32) -> (i32, i32) {
  var a = 0
  for i in 0..n { a += i }              # 0 up to n, without n
  for i in 0..=n by 2 { a += i }        # with n, every second one
  while a > 100 { a = a // 2 }
  loop {
    a += 1
    if a % 7 == 0 { stop }              # leaves the loop
    if a % 2 == 0 { skip }              # goes on with the next round
  }
  if a > 1000 { fail "too many" }       # ends the program with an error
  let b = if a > 10 { 1 } else { 2 }    # an if can be a value
  return a, b                           # several numbers can come back
}
```

`let` names a value, `var` names one that changes.

Built in: `abs` `min` `max` `clamp` `floor` `ceil` `trunc` `round` `nearest` `sqrt` `sin` `cos` `tan` `asin` `acos` `atan` `atan2` `exp` `log` `log2` `log10` `pow` `hypot` `clz` `pixel` `f32bits` `f32from`, and `pi` and `infinity`. `round` rounds like JavaScript, `nearest` rounds halves to the even number like a canvas does.

### each: the fast loop

`for` takes one number after another. `each` promises that the rounds don't depend on each other, so WebAssembly runs 4, 8 or 16 of them at once. This is where the speed comes from.

```stormy
export fn compare(a: [f32], b: [f32], out far: [u8]) -> f64 {
  sum total
  each i in 0..a.length {
    let d = abs(a[i] - b[i])
    if d > 10.0 { skip }
    far[i] = pixel(d * 25.5)
    total += d
  }
  return total
}
```

The compiler checks the promise:

- A round may write only places of its own, like `out[i]` or `out[4 * i + 1]`.
- It can't `stop` or `return`, but it can `skip`. `if`, small functions and inner `for` loops all work. An inner loop needs the same range in every round.
- All rounds read from the same arrays. `let row = v[v.next[r]] else skip` is fine, a row of `v` for some rounds and another array for the rest isn't.
- Decimals are added up in a `sum`. The order of adding changes the last digits of a decimal, so a `sum` has a fixed order that both outputs follow: round `i` goes into pile `i % 8`, and at the end the piles are added up half by half. `sum total by 4` (or 16) picks another number of piles. It's not the order of a plain loop, so check what it does to an answer that has to stay the same.
- Whole numbers can be counted with `+=`, and `x = min(x, ...)`, `max`, `and`, `or` work too.

What makes an `each` loop fast: reading and writing places side by side (`a[i]`, or `a[4 * i]` for bytes), and plain math. Looking places up (`table[a[i]]`) works, but goes one by one. `sin`, `pow` and the like can't be used in it.

## Radar layers

People can write their own radar layer in Stormy: a name, and rules that each give a color to the places where they're true.

```layer
# Where a storm turns while it rains hard.
layer "Danger spots"

color pink "Rotation inside the storm"
  where rotation > 0.4 and rain > 30 dBZ

color orange "Very heavy core, hail possible"
  where rain > 55 dBZ

color gray "Other rain"
  where rain > 15 dBZ
```

The first rule that's true gives a place its color. `color none where ...` keeps places empty. The text in quotes is for the legend and can be left out.

| A rule can read | Unit | What it is |
| --- | --- | --- |
| `rain` | dBZ | how strong the echo is (reflectivity) |
| `wind` | kt | wind away from the radar (above 0) or toward it (below 0), unfolded |
| `storm_wind` | kt | the same without the storm's own movement |
| `rotation` | none | rotation, adjusted for how far away it is (NROT) |
| `correlation` | none | how alike the drops are, 0 to 1 |
| `zdr` | dB | how flat the drops are |
| `from_radar`, `from_place` | km | distance over the ground from the radar, and from the person's place |

The first six are also there from one scan ago: `rain_before`, `wind_before` and so on. When the storm's movement is known, they're looked up where the storm was then.

Any of them can be missing. A rule doesn't need `else` for that: `and` is false as soon as one side is false, and `or` true as soon as one is true, whatever is missing on the other side. A place where missing data keeps a rule from being told, and no rule before it was true, gets thin stripes, so that it doesn't look like "nothing here". When a later rule is true there, its color shows with the stripes over it: it's known to rain there, say, but not whether it also turns.

Values and functions of its own go in front of the rules:

```layer
layer "Fast and near"

const near = 60 mi

fn strength(speed: f32 kt?) -> f64 {
  let known = speed else return 0
  return clamp(abs(known) / 50 kt, 0, 2)
}

let close = from_radar to mi < near

color purple "Strong wind near the radar" where close and strength(wind) > 1.2
color silver "Some wind" where strength(wind) > 0.5
```

What isn't there: arrays, `each`, `sum`, `state`, `table`, `fail`, `export`, and functions that call themselves. The colors are pink, purple, blue, cyan, teal, lime, gold, orange, brown, white, silver and gray. Those of official warnings aren't among them, and a name or a legend that sounds like an official warning isn't taken.

A layer's code can come from a stranger's link, so it's never trusted:

- It becomes WebAssembly that's given nothing but `Math` and its own memory (4 MB at most). It never becomes JavaScript, so the content policy stays as strict as it is, and a browser without WebAssembly doesn't offer layers.
- It counts its steps and stops itself at a limit far above what any useful layer needs.
- It runs in a worker of its own that takes away its own access to the network, storage and other windows before it reads the first line. The page replaces that worker when it doesn't answer.
- Its size, name, texts and number of rules have limits (`LIMITS` in `lib/pro/layers/model.ts`).

`compiler/layer.ts` turns a layer into one ordinary `paint` function. All that has to do with radar is in `src/lib/pro/layers/`.

## When something is wrong

The compiler says what and where, and all mistakes at once:

```text
wind.stormy, line 4:
  let x = speed + 5 kt
          ^^^^^^^^^^^^
This adds kt to mps. Turn one into the other first: `... to mps`.
```

A program that reaches outside an array stops with a `StormyStop` that names the line. It never reads or writes anything else.

## How it works

| File in `src/lib/stormy/` | What it does |
| --- | --- |
| `compiler/lexer.ts`, `parser.ts` | text to a tree |
| `compiler/check.ts`, `units.ts` | kinds, units, missing numbers; the tree to simple steps |
| `compiler/each.ts` | proves that the rounds of an `each` don't meet |
| `compiler/optimize.ts` | small functions written out, checks and math moved in front of loops, nothing worked out twice |
| `compiler/rows.ts` | rows and parts of arrays as places in the whole array |
| `compiler/lanes.ts` | `each` loops to SIMD, with a mask for the rounds that don't take part |
| `compiler/wasm.ts`, `js.ts` | the two outputs |
| `compiler/native.ts` | a third one, C for machine code (below) |
| `compiler/layer.ts` | radar layers: a name and rules to a function that paints |
| `compiler/wrap.ts` | the TypeScript file |
| `runtime.ts` | loads and runs it |
| `testing.ts`, `fuzz.ts` | for tests |

The runtime starts WebAssembly when a program is first used. The site's content policy has to allow it (`'wasm-unsafe-eval'`). Where it's blocked, missing, or has no SIMD (Safari before 16.4), the plain JavaScript runs instead and nobody notices more than the time. WebAssembly's memory never shrinks, so one that grew over 16 MB is dropped after the job, and a smaller one when the program wasn't used for 5 seconds. The compiled program stays, so the next job starts as fast.

Tests hold both outputs to the same bits, -0 and NaN included: `agree` in `testing.ts` runs a program four ways (both outputs, with the checks moved and with every check in place), and `fuzz.test.ts` compares random programs with JavaScript written separately.

## Machine code

A Stormy program can also become machine code for x86-64 and ARM64 computers. The app doesn't use it: it's an experiment for a program of our own outside the browser, and it lives in `engine/stormy`. It needs Linux or a Mac, and clang.

```bash
npm run stormy:native                  # the tests of Stormy and of the radar math, on machine code
npm run stormy:measure SCAN SCAN ...   # how fast each program is, on Level II files from NOAA
```

`compiler/native.ts` prints C from the same form that WebAssembly is printed from, one operation after the other. `engine/stormy/native/stormy.h` says what each operation does, by WebAssembly's rules. clang or GCC does the rest.

- **The same bits.** Vectors have 128 bits, as in WebAssembly, and the order of adding is the same. The compiler may not join a multiplication and an addition (`-ffp-contract=off`), because that rounds once instead of twice. `npm run stormy:measure` gives both versions the same memory before every call and compares all of it afterward.
- **Sine and the like** come from [CORE-MATH](https://core-math.gitlabpages.inria.fr), which always gives the nearest number there is. Chromium 159 does too, in every value that was compared. Older browsers and Node 22 are one bit off now and then, so in the tests `Math` is replaced by the same functions. `tan`, `acos`, `atan`, the logarithms, `pow` and `hypot` have no native version yet, and the compiler says so.
- **Memory.** A program has a block of its own, like in WebAssembly. All that a 32-bit address can reach is set aside for it, and what isn't in use can't be read or written: a mistake in the compiler ends the process and can't reach anything else.
- **Several cores.** Each core gets a program of its own with its own memory, so nothing is shared. That works where the jobs don't need each other, like the records of a file.
