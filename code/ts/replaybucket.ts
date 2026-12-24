// NOAA's file store of June 18, 2025, played again from a second on, at the speed it had. node replaybucket.mjs <port> <start, ISO>
import { createServer } from "node:http"; import { readFileSync, createReadStream, statSync } from "node:fs";
const [, , port, from] = process.argv as string[]; const F = JSON.parse(readFileSync("replay/index.json", "utf8")) as [string, number, number][]; const put = new Map(F.map((f) => [f[0], f[1]])); const keys = F.map((f) => f[0]);
const t0 = Date.now(), start = Date.parse(from!), now = () => start + Date.now() - t0; let asked = 0, bytes = 0;
const first = (p: string) => { let a = 0, b = keys.length; while (a < b) { const m = (a + b) >> 1; if (keys[m]! < p) a = m + 1; else b = m; } return a; };
const server = createServer((q, r) => { asked++; const u = new URL(q.url!, "http://x"); r.setHeader("Date", new Date(now()).toUTCString()); const p = u.searchParams.get("prefix");
  if (u.pathname === "/stats") return void r.end(JSON.stringify({ now: new Date(now()).toISOString(), asked, bytes }));
  if (p !== null) { const after = u.searchParams.get("start-after") ?? ""; let o = ""; for (let i = first(p); i < keys.length && keys[i]!.startsWith(p); i++) { const k = keys[i]!; if (k > after && put.get(k)! <= now()) o += `<Contents><Key>${k}</Key><LastModified>${new Date(put.get(k)!).toISOString()}</LastModified></Contents>`; } return void r.end(`<ListBucketResult>${o}</ListBucketResult>`); }
  const k = u.pathname.slice(1), t = put.get(k); if (!t || t > now()) { r.statusCode = 404; return void r.end(); }
  const f = "replay/files/" + k, n = statSync(f).size; bytes += n; r.setHeader("Content-Length", n); r.setHeader("Last-Modified", new Date(t).toUTCString()); createReadStream(f).pipe(r); });
server.keepAliveTimeout = 75_000;
server.listen(+port!, "127.0.0.1");
