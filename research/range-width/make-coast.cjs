// The sea coast of the 48 states as a rough line (about 10 km), for region.py: node make-coast.cjs <folder of node_modules>
const path = require("path"), fs = require("fs"), M = path.resolve(process.argv[2]);
const { feature } = require(path.join(M, "topojson-client")), topo = require(path.join(M, "us-atlas/nation-10m.json"));
// The sea: not the borders with Canada and Mexico, nor the Great Lakes.
const sea = ([x, y]) => (x < -116.5 && y < 48.45 && !(x > -122.75 && y > 49) && x > -125.5) || (x > -97.6 && x < -80 && y < 31) || (x > -82 && y < 38.5) || (x > -77.5 && y < 41.6) || (x > -73.8 && y < 43.2) || (x > -71 && y < 44.9 && x > -70.95 - 0);
const lines = [];
for (const poly of feature(topo, topo.objects.nation).features[0].geometry.coordinates) for (const ring of [poly[0]]) {
  if (!ring.some(([x, y]) => x > -125.5 && x < -66 && y > 24 && y < 50)) continue;
  let run = [];
  for (const p of ring) if (p[0] > -125.5 && p[0] < -66 && p[1] > 24.3 && p[1] < 50 && sea(p)) run.push(p); else { if (run.length > 1) lines.push(run); run = []; }
  if (run.length > 1) lines.push(run);
}
const k = Math.cos((37 * Math.PI) / 180), T = 0.1;
const off = (p, a, b) => { const dx = (b[0] - a[0]) * k, dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * k * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot((p[0] - a[0]) * k - t * dx, p[1] - a[1] - t * dy); };
function thin(l) { let m = 0, at = 0; for (let i = 1; i < l.length - 1; i++) { const d = off(l[i], l[0], l.at(-1)); if (d > m) [m, at] = [d, i]; } return m > T ? [...thin(l.slice(0, at + 1)).slice(0, -1), ...thin(l.slice(at))] : [l[0], l.at(-1)]; }
const out = lines.filter((l) => l.length > 40).map((l) => { const h = l.length >> 1; return [...thin(l.slice(0, h + 1)).slice(0, -1), ...thin(l.slice(h))].map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]); });
fs.writeFileSync(path.join(__dirname, "coast.json"), JSON.stringify(out)); console.log(out.map((l) => `${l.length} points ${l[0]} … ${l.at(-1)}`).join("\n"));
