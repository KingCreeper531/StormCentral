// Stands in for the second server: a forecast of 9 KB after 20 ms, a tile of 4 to 44 KB after 10 (radar-server/, measured).
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
const serve = (port, ms, size) => createServer((_, res) => setTimeout(() => res.end(randomBytes(size())), ms)).listen(port, "127.0.0.1");
serve(8090, 20, () => 9_000);
let n = 0;
serve(8092, 10, () => [4_000, 12_000, 20_000, 22_000, 24_000, 44_000][n++ % 6]);
