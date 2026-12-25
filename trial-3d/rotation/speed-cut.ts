/** node speed-cut.mjs <volume> <out>: the pieces of a volume up to the end of its first lowest wind scan. */
import { readFileSync, writeFileSync } from "node:fs";
import { elevationsIn, recordSize, unpackRecord, VOLUME_HEADER } from "../../src/lib/pro/nexrad/level2";
const raw = new Uint8Array(readFileSync(process.argv[2]!)), dv = new DataView(raw.buffer, raw.byteOffset);
let p = VOLUME_HEADER; for (;;) { const n = recordSize(dv, p), e = elevationsIn(unpackRecord(raw.subarray(p + 4, p + 4 + n))!); if (e && e.length && Math.min(...e) > 2) break; p += 4 + n; }
writeFileSync(process.argv[3]!, raw.subarray(0, p)); console.log("whole", raw.length, "lowest", p);
