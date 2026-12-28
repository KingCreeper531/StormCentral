import "server-only";
import { promisify } from "node:util";
import { inflate } from "node:zlib";
import * as hdf5 from "jsfive";

/**
 * Reads the packed blocks of numbers in an HDF5 file (netCDF 4 is one too) one after the other, each unpacked on zlib's
 * own threads. jsfive, which finds them, would unpack everything on the main one and make a list of numbers of it.
 */

const unpack = promisify(inflate);
/** Lets whoever waits have their turn. */
export const turn = () => new Promise<void>((done) => setImmediate(done));

/** No block of the files we read is larger. */
const MAX_BLOCK = 8 << 20;

interface Layout {
  _chunk_address: number;
  _chunks: number[];
  _get_chunk_params(): void;
  filter_pipeline: Map<string, unknown>[] | null;
}

export interface Hdf5 {
  attrs(path: string): Record<string, unknown>;
  /** A short row of numbers, such as the latitudes. */
  numbers(path: string): ArrayLike<number>;
  dataset(path: string): { shape: number[]; dtype: string; block: number[]; /** Each block and where it starts. `wanted`: which ones; `part`: only so many numbers of each, from the one at `from`. */ blocks(wanted?: (at: number[]) => boolean, part?: { from: number; count: number }): AsyncGenerator<{ at: number[]; values: Float64Array }> };
}

/** Text and numbers of an attribute, whatever jsfive made of them. */
export const text = (v: unknown) => String(v ?? "").replace(/\0+$/, "");

export function openHdf5(bytes: Uint8Array<ArrayBuffer>): Hdf5 {
  const whole = bytes.byteOffset || bytes.byteLength !== bytes.buffer.byteLength ? bytes.slice() : bytes;
  let file: hdf5.File;
  // jsfive throws strings and other non-Errors.
  const orError = <T>(run: () => T): T => {
    try {
      return run();
    } catch (err) {
      throw new Error(`not such a file (${err instanceof Error ? err.message : String(err)})`);
    }
  };
  orError(() => (file = new hdf5.File(whole.buffer, "radar.h5")));
  return {
    attrs: (path) => orError(() => file.get(path).attrs),
    numbers: (path) => orError(() => (file.get(path) as hdf5.Dataset).value),
    dataset: (path) =>
      orError(() => {
        const data = file.get(path) as hdf5.Dataset;
        const layout = (data as unknown as { _dataobjects: Layout })._dataobjects;
        layout._get_chunk_params();
        const block = [...layout._chunks];
        const kinds = (layout.filter_pipeline ?? []).map((f) => f.get("filter_id")).join();
        const size = block.reduce((a, b) => a * b, 8);
        // Packed (1), or shuffled first (2).
        if (data.dtype !== "<f8" || (kinds !== "1" && kinds !== "2,1") || !(size <= MAX_BLOCK)) throw new Error("numbers or packing of another kind");
        async function* blocks(wanted: (at: number[]) => boolean = () => true, { from, count } = { from: 0, count: size / 8 }) {
          for (const c of blocksOf(whole, layout._chunk_address, block.length)) {
            if (!wanted(c.at)) continue;
            // All in one piece: from zlib's usual 16 KB it takes twice as long.
            const raw = await unpack(whole.subarray(c.from, c.from + c.size), { chunkSize: size + 64, maxOutputLength: size + 64 });
            if (raw.length !== size || raw.byteOffset % 8) throw new Error("a block is cut off");
            yield { at: c.at, values: kinds === "1" ? new Float64Array(raw.buffer, raw.byteOffset + from * 8, count) : unshuffled(raw, from, count) };
            await turn();
          }
        }
        return { shape: [...data.shape], dtype: "<f8", block, blocks };
      }),
  };
}

/** HDF5's "shuffle": first the first byte of all numbers, then the second … */
function unshuffled(raw: Uint8Array, from: number, count: number): Float64Array {
  const n = raw.length / 8;
  const out = new Uint8Array(count * 8);
  for (let b = 0; b < 8; b++) for (let i = 0, at = b * n + from; i < count; i++, at++) out[i * 8 + b] = raw[at]!;
  return new Float64Array(out.buffer);
}

/** Where the blocks lie in the file: HDF5's own tree of them (version 1, node type 1). */
function blocksOf(bytes: Uint8Array<ArrayBuffer>, root: number, dims: number): { from: number; size: number; at: number[] }[] {
  const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: { from: number; size: number; at: number[] }[] = [];
  const walk = (node: number, depth: number) => {
    if (depth > 4 || file.getUint32(node, false) !== 0x54524545 || file.getUint8(node + 4) !== 1) throw new Error("not a tree of blocks");
    const level = file.getUint8(node + 5);
    const n = file.getUint16(node + 6, true);
    // One more than the data has: the last is about the bytes of a number.
    const step = 8 + (dims + 1) * 8 + 8;
    for (let i = 0; i < n; i++) {
      const at = node + 24 + i * step;
      const child = Number(file.getBigUint64(at + step - 8, true));
      if (level > 0) walk(child, depth + 1);
      else out.push({ from: child, size: file.getUint32(at, true), at: Array.from({ length: dims }, (_, d) => Number(file.getBigUint64(at + 8 + d * 8, true))) });
      if (out.length > 1000) throw new Error("too many blocks");
    }
  };
  walk(root, 0);
  return out;
}
