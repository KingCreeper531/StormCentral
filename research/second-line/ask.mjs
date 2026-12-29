// The app's side: a forecast's question ten times a second, alone and beside a burst of 48 tiles (1 MB) every five seconds.
const [, , name, seconds] = process.argv;
const at = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
const get = async (port) => {
  const t = performance.now();
  try {
    await (await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(28_000) })).arrayBuffer();
  } catch {
    return 28_000;
  }
  return performance.now() - t;
};
async function round(label, tilesAt) {
  const asked = [];
  const bursts = [];
  let under = false;
  const wait = [];
  const end = performance.now() + seconds * 1000;
  const burst = tilesAt && setInterval(() => {
    if (under) return;
    under = true;
    const t = performance.now();
    wait.push(Promise.all(Array.from({ length: 48 }, () => get(tilesAt))).then(() => { under = false; bursts.push([t, performance.now()]); }));
  }, 5_000);
  while (performance.now() < end) {
    const t = performance.now();
    wait.push(get(8190).then((ms) => asked.push([t, ms])));
    await new Promise((r) => setTimeout(r, 60 + Math.random() * 80));
  }
  clearInterval(burst);
  await Promise.all(wait);
  // Those a burst can have held up: under way at any moment of one.
  const during = tilesAt ? asked.filter(([t, ms]) => bursts.some(([a, b]) => t < b && t + ms > a)) : asked;
  const show = (list) => { const s = list.map(([, ms]) => ms).sort((a, b) => a - b); return `${String(s.length).padStart(4)}: half ${at(s, 0.5).toFixed(0)}, 95 of 100 ${at(s, 0.95).toFixed(0)}, 99 ${at(s, 0.99).toFixed(0)}, over 2 s ${s.filter((x) => x > 2000).length}`; };
  const took = bursts.map(([a, b]) => b - a).sort((a, b) => a - b);
  console.log(`${name} | ${label.padEnd(24)} | all ${show(asked)} | during a burst ${show(during)}${took.length ? ` | a burst takes ${at(took, 0.5).toFixed(0)}, 95 of 100 ${at(took, 0.95).toFixed(0)}` : ""}`);
}
await round("forecast alone", 0);
await round("tiles on the same line", 8192);
await round("tiles on their own line", 8292);
process.exit(0);
