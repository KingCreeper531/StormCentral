import http from "node:http"; import { readFileSync } from "node:fs"; import { deflateRawSync } from "node:zlib";
const F = import.meta.dirname + "/../../../src/lib/world/fixtures/";
const fx = (n) => readFileSync(F + n + ".xml", "utf8");
const T0 = Date.now(); const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z/, "-00:00");
const H = 3.6e6;
const st = { list: {}, files: {} }; // list[id] = {mode, ms}; files[id] = { name: {mode, ms, body} }
const W = (id, n, from, to, { type = "Alert", refs = "", color = "Orange", headline = "Snow storm " + n } = {}) => { let b = fx(id); return b.replace(/<identifier>[^<]*/, `<identifier>${n}`).replace(/<sent>[^<]*/, `<sent>${iso(Date.now())}`).replace(/<msgType>[^<]*/, `<msgType>${type}`).replace(/<references>[^<]*<\/references>/, refs ? `<references>x,${refs},${iso(T0)}</references>` : "").replace(/<onset>[^<]*/g, `<onset>${iso(from)}`).replace(/<expires>[^<]*/g, `<expires>${iso(to)}`).replace(/<headline>[^<]*/g, `<headline>${headline}`).replace(/(<valueName>Color<\/valueName>\s*<value>)[^<]*/g, `$1${color}`); };
st.files.is = {};
const other = { no: "no-blowing-snow", ec: "ec-extreme-rain", cr: null, bw: "bw-heat-1", mx: "mx-cold-front-4715", cl: null, dz: "dz-rain", nz: "nz-watch", fi: "fi-sea-wind" };
for (const [id, f] of Object.entries(other)) st.files[id] = f ? { ["f-" + id]: { mode: "ok", ms: 100, body: fx(f) } } : {};
const zip = (files) => { const parts = [], table = []; let at = 0; for (const f of files) { const body = deflateRawSync(f), head = Buffer.alloc(31); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt16LE(1, 26); const row = Buffer.alloc(47); row.writeUInt32LE(0x02014b50, 0); row.writeUInt16LE(8, 10); row.writeUInt32LE(body.length, 20); row.writeUInt32LE(f.length, 24); row.writeUInt16LE(1, 28); row.writeUInt32LE(at, 42); parts.push(head, body); table.push(row); at += head.length + body.length; } const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(at, 16); return Buffer.concat([...parts, ...table, end]); };
const dezip = zip([Buffer.from(fx("de-gusts-with-hole-above-800m"))]);
const stamp = new Date(Date.now() - H).toISOString().replace(/\D/g, "").slice(0, 14);
const log = [];
const send = (res, { mode = "ok", ms = 100 } = {}, body, type = "application/xml") => {
  if (mode === "hang") return;
  setTimeout(() => { if (mode === "503") return res.writeHead(503).end("busy"); if (mode === "page") return res.writeHead(200).end("<!DOCTYPE html><html><body>error</body></html>"); res.writeHead(200, { "Content-Type": type, Date: new Date().toUTCString() }).end(body); }, ms);
};
http.createServer((req, res) => {
  const base = "http://127.0.0.1:3399"; const [, id, what, name] = req.url.split("/");
  if (id === "ctl") { let b = ""; req.on("data", (c) => (b += c)).on("end", () => { const q = b ? JSON.parse(b) : {};
    for (const [n, f] of Object.entries(q.is ?? {})) { if (f === null) delete st.files.is[n]; else st.files.is[n] = { ...st.files.is[n], ...f, ...(f.make && { body: W(f.make.fixture, n, Date.now() + (f.make.from ?? -1) * H, Date.now() + (f.make.to ?? 8) * H, f.make) }) }; }
    if (q.list) Object.assign(st.list, q.list); if (q.allfiles) for (const [i, m] of Object.entries(q.allfiles)) for (const f of Object.values(st.files[i])) Object.assign(f, m);
    res.end(JSON.stringify({ is: Object.fromEntries(Object.entries(st.files.is).map(([n, f]) => [n, f.mode + ":" + f.ms])), list: st.list, log: log.splice(0) })); }); return; }
  log.push([Date.now(), req.url]);
  if (id === "de") return send(res, st.list.de, dezip);
  if (id === "jp") { if (what === "data") return send(res, {}, fx("jp-thunder-snow")); return send(res, st.list.jp, `<feed xmlns="x"><entry><id>${base}/jp/data/${stamp}_0_VPWW61_180000.xml</id></entry></feed>`); }
  if (what?.startsWith("list")) return send(res, st.list[id], `<rss><channel>${Object.keys(st.files[id] ?? {}).map((n) => `<item><link>${base}/${id}/f/${n}</link><pubDate>${new Date().toUTCString()}</pubDate></item>`).join("")}</channel></rss>`);
  const f = st.files[id]?.[name]; if (!f) return res.writeHead(404).end(); send(res, f, f.body);
}).listen(3399, "127.0.0.1", () => console.log("up"));
