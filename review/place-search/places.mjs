import fs from "node:fs"; import zlib from "node:zlib"; import { readList, placeSearch } from "./search.mjs";
const W = "/tmp/claude-0/s/321482972071/scratchpad/wt/pressed";
const b = zlib.brotliDecompressSync(fs.readFileSync(W + "/src/lib/place-search/data/search.br"));
const s = placeSearch(await readList(new Uint8Array(b.buffer, b.byteOffset, b.length)));
export const find = (q, near) => s(q, near);
