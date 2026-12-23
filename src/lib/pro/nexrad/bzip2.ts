/**
 * bzip2 decompression for NEXRAD files (Level II LDM records and compressed
 * Level III products), without Node's `Buffer`, so it runs in a Web Worker
 * and on the server. The work itself is `stormy/kernels/bzip2.stormy`; the
 * plain way of doing it is kept in `testing.ts`.
 */
import { bzip2 } from "@/lib/stormy/kernels/bzip2";

/** Room for what comes out: the largest record of a Level II volume is about 1.1 MB. */
const ROOM = 1_300_000;
/** A size a file claims isn't trusted further than this; a bigger output gets its room when it turns out to need it. */
const MOST_HINTED = 4_000_000;

/** Decompress one or more concatenated bzip2 streams. `most`: give up past this many bytes (45 bytes can unpack to 45 MB). */
export function bunzip2(data: Uint8Array, sizeHint = data.length * 6, most = Infinity): Uint8Array {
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
