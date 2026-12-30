import { crc32, inflateRawSync } from "node:zlib";

/**
 * The files in a zip archive, unpacked with a limit on their number and their size together. By its table at the end, as
 * every zip has it; no paths are followed and nothing is written anywhere. Throws for one that isn't whole. Null in the
 * place of a file that isn't what its sum in the table says.
 */
export function unzip(zip: Buffer, { files, bytes }: { files: number; bytes: number }): (Buffer | null)[] {
  let end = zip.length - 22;
  for (const stop = Math.max(0, end - 65_535); end >= stop && zip.readUInt32LE(end) !== 0x06054b50; ) end--;
  if (end < 0 || zip.readUInt32LE(end) !== 0x06054b50) throw new Error("not a zip");
  const count = zip.readUInt16LE(end + 10);
  if (count > files) throw new Error(`${count} files`);
  const out: (Buffer | null)[] = [];
  let left = bytes;
  for (let i = 0, at = zip.readUInt32LE(end + 16); i < count; i++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error("a broken zip");
    const [method, sum, packed, size] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 16), zip.readUInt32LE(at + 20), zip.readUInt32LE(at + 24)];
    const local = zip.readUInt32LE(at + 42);
    at += 46 + zip.readUInt16LE(at + 28) + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    if (zip.readUInt32LE(local) !== 0x04034b50) throw new Error("a broken zip");
    const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const body = zip.subarray(from, from + packed);
    if (body.length !== packed || (method !== 0 && method !== 8)) throw new Error("a broken zip");
    // What it says of its size is only what it says: the limit counts while it's unpacked.
    const file = method === 0 ? body : inflateRawSync(body, { maxOutputLength: Math.max(1, left) });
    if (file.length !== size) throw new Error("a broken zip");
    if ((left -= file.length) < 0) throw new Error("too large");
    out.push(crc32(file) === sum ? file : null);
  }
  return out;
}
