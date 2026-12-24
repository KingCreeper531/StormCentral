/** Stands in for the storage while trying the map out: serves a folder the build wrote (--out), with byte ranges. `node serve.mjs DIR [PORT] [DELAY_MS]` */
import { createReadStream, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { headersFor } from "./store";

const [dir = ".", port = "8790", delay = "0"] = process.argv.slice(2);
const root = path.resolve(dir);

createServer((req, res) => {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "range", "access-control-expose-headers": "content-range", "access-control-max-age": "86400" };
  if (req.method === "OPTIONS") return void res.writeHead(204, cors).end();
  const file = path.join(root, path.normalize(decodeURIComponent(new URL(req.url!, "http://x").pathname)));
  const size = file.startsWith(root + path.sep) ? (statSync(file, { throwIfNoEntry: false })?.size ?? -1) : -1;
  setTimeout(() => {
    if (size < 0) return void res.writeHead(404, cors).end();
    const headers = { ...cors, "accept-ranges": "bytes", ...headersFor(file.includes(`${path.sep}t${path.sep}`) ? "tile" : file.endsWith(".json") ? "json" : "file") };
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "");
    if (!range) return void createReadStream(file).pipe(res.writeHead(200, { ...headers, "content-length": size }));
    const from = Number(range[1]);
    const to = Math.min(size - 1, range[2] ? Number(range[2]) : size - 1);
    if (from > to) return void res.writeHead(416, { ...cors, "content-range": `bytes */${size}` }).end();
    createReadStream(file, { start: from, end: to }).pipe(res.writeHead(206, { ...headers, "content-length": to - from + 1, "content-range": `bytes ${from}-${to}/${size}` }));
  }, Number(delay));
}).listen(Number(port), "127.0.0.1", () => console.log(`${root} on http://127.0.0.1:${port}`));
