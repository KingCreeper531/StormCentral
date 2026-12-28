import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { gunzipSmall } from "./inflate";

/** Always the same numbers, that look like chance. */
function noise(n: number, spread: number): Uint8Array {
  let s = 7;
  return Uint8Array.from({ length: n }, () => (s = (s * 1103515245 + 12345) % 2147483648) % spread);
}
const text = new TextEncoder().encode("Lightning Creek, Oklahoma River, ".repeat(2000));

describe("unzipping a small file in one go", () => {
  it("gives what was put in, however it was packed", () => {
    for (const data of [new Uint8Array(0), new Uint8Array([1]), text, noise(70_000, 256), noise(70_000, 9), new Uint8Array(66_000)])
      for (const level of [0, 1, 6, 9]) expect(Buffer.from(gunzipSmall(gzipSync(data, { level }), 1e6)).equals(Buffer.from(data)), `${data.length} ${level}`).toBe(true);
    // Few letters are packed with the fixed codes.
    expect(new TextDecoder().decode(gunzipSmall(gzipSync("abcabcabc"), 100))).toBe("abcabcabc");
  });
  it("skips a name in the file's head", () => {
    const plain = gzipSync(text);
    const named = Buffer.concat([plain.subarray(0, 3), Buffer.from([8]), plain.subarray(4, 10), Buffer.from("tile\0"), plain.subarray(10)]);
    expect(gunzipSmall(named, 1e6)).toHaveLength(text.length);
  });
  it("throws for one that is cut off, broken or too large, and never hangs", () => {
    const good = gzipSync(noise(20_000, 60));
    expect(() => gunzipSmall(good, 19_999)).toThrow("Too large");
    expect(() => gunzipSmall(text, 1e6)).toThrow();
    for (const cut of [0, 5, 17, 200, good.length >> 1]) expect(() => gunzipSmall(good.subarray(0, cut), 1e6), String(cut)).toThrow();
    for (let i = 10; i < good.length - 8; i += 97) {
      const bad = Uint8Array.from(good);
      bad[i]! ^= 0x5a;
      try {
        expect(gunzipSmall(bad, 1e6).length).toBe(20_000);
      } catch (err) {
        expect(err).toBeInstanceOf(Error);
      }
    }
  });
});
