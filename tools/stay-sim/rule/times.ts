import { readFileSync } from "node:fs";
import { App, clock, type How } from "./app";
const HOUR = 3_600_000, MIN = 60_000;
const NOW = Date.parse("2026-12-29T23:30:00Z");
const fx = (n: string) => readFileSync(`src/lib/world/fixtures/${n}.xml`, "utf8");
const east = fx("is-snowstorm-update-allclear");
const EAST_ID = "is-IMO-08459b12-518e-4337-a280-806f49206371", OLDER = "is-IMO-2f185eee-75c2-4a4b-aaa4-2009569935a7";
/** Iceland's real file with another name, references, kind, time and phase. */
const ice = (id: string, o: { type?: string; refs?: string[]; sent?: string; from?: string; to?: string | null; color?: string; place?: string } = {}) => {
  let x = east.replace(EAST_ID, id).replace(/<references>.*<\/references>/, o.refs ? `<references>${o.refs.map((r) => `IMO-Icelandic_Met_Office,${r},2026-12-29T09:51:08-00:00`).join(" ")}</references>` : "");
  x = x.replace("<msgType>Update", `<msgType>${o.type ?? (o.refs ? "Update" : "Alert")}`);
  if (o.sent) x = x.replace(/<sent>[^<]*/, `<sent>${o.sent}`);
  if (o.from) x = x.replace(/<onset>[^<]*/g, `<onset>${o.from}`);
  if (o.to === null) x = x.replace(/<expires>[^<]*<\/expires>/g, ""); else if (o.to) x = x.replace(/<expires>[^<]*/g, `<expires>${o.to}`);
  if (o.color) x = x.replaceAll("<value>Yellow", `<value>${o.color}`);
  if (o.place) x = x.replaceAll("East Iceland", o.place).replaceAll("Austurland að Glettingi", o.place);
  return x;
};
const URLS: Record<string, [string, string]> = { is: ["https://api.vedur.is/cap/v1/capbroker/active/feed/met", "https://api.vedur.is/"], ec: ["https://cap-sources.s3.amazonaws.com/ec-inamhi-es/rss.xml", "https://cap-sources.s3.amazonaws.com/"], no: ["https://api.met.no/weatherapi/metalerts/2.0/current.xml", "https://api.met.no/"] };
let files: Record<string, string | null> = {};
let listDown = false;
const how: How = async (url) => {
  const [list, base] = Object.values(URLS).find(([l, b]) => url === l || url.startsWith(b))!;
  if (url === list) { if (listDown) throw new Error("timeout"); return { body: Buffer.from(`<rss><channel>${Object.keys(files).map((n) => `<item><link>${base}${n}</link><pubDate>${new Date(clock.now - 60_000).toUTCString()}</pubDate></item>`).join("")}</channel></rss>`), tag: null }; }
  const f = files[url.slice(base.length)];
  if (!f) throw new Error("timeout");
  return { body: Buffer.from(url.startsWith(URLS.is[1]) ? f : f.replaceAll("<responseType>AllClear</responseType>", "").replace(/(<polygon>)[^<]*/g, "$1-1,-79 -1,-78 -2,-78 -2,-79 -1,-79")), tag: null };
};
const show = (a: App) => `${a.v.padEnd(6)} ${a.kept ? "(from disk) " : ""}${a.tells(clock.now).padEnd(8)} [${a.shown(clock.now).map((w) => `${w.id.slice(3)}${w.level ? ` ${w.level.word}` : ""}${w.maybeWithdrawn ? " MAYBE WITHDRAWN" : ""}`).join(", ")}]`;
async function scene(name: string, id: string, run: (s: { step: (what: string, f: Record<string, string | null>, at?: number) => Promise<void>; restart: (written?: boolean) => Promise<void>; endReader: (written?: boolean) => Promise<void>; say: (what: string) => void; apps: App[] }) => Promise<void>) {
  console.log(`\n### ${name}`);
  clock.now = NOW; clock.timers = [];
  const apps = (["branch", "live"] as const).map((v) => new App(v, id, how, 5 * MIN));
  const say = (what: string) => { console.log(`  ${what}`); for (const a of apps) console.log(`     ${show(a)}`); };
  await run({
    apps, say,
    async step(what, f, at) { files = f; clock.now = at ?? clock.now + 5 * MIN; for (const a of apps) { a.due = { at: 0, failures: 0 }; await a.flush(); await a.turn(clock.now); } say(what); },
    async restart(written = true) { if (written) { clock.now += 61_000; for (const a of apps) await a.flush(); } for (const a of apps) await a.restart(clock.now); say(`-- server restarts${written ? "" : ", before the last minute was written"} --`); },
    async endReader(written = true) { if (written) { clock.now += 61_000; for (const a of apps) await a.flush(); } for (const a of apps) await a.killHelper(); say(`-- the reader's process ends (SIGKILL)${written ? "" : ", before the last minute was written"} --`); },
  });
}

const A = ice("A", { sent: "2026-12-29T21:00:00-00:00", to: "2027-01-03T00:00:00-00:00" }), E = ice("E", { to: null, place: "Westfjords", sent: "2026-12-29T21:00:00-00:00" });
const swap = async (name: string, first: "branch" | "live", second: "branch" | "live", half: boolean) => {
  console.log(`\n### ${name}`); clock.now = NOW; clock.timers = [];
  const a = new App(first, "is", how, 5 * MIN);
  files = { A, E }; await a.turn(clock.now); clock.now += 5 * MIN;
  if (half) { files = { A: A, E: null }; await a.flush(); await a.killHelper(); await a.turn(clock.now); console.log("  first, after a half list", show(a)); clock.now += 5 * MIN; }
  await a.flush(); clock.now += 61_000; await a.flush(); await a.killHelper();
  const b = new App(second, "is", how, 5 * MIN); b.disk = a.disk;
  await b.restart(clock.now); console.log("  second, from the disk    ", show(b));
  files = { A: null, E: null }; await b.turn(clock.now); console.log("  second, nothing but the list", show(b));
  files = { A, E }; b.due = { at: 0, failures: 0 }; clock.now += 5 * MIN; await b.turn(clock.now); console.log("  second, all answers      ", show(b));
};
await swap("the disk of the LIVE version read by the branch", "live", "branch", false);
await swap("the disk of the BRANCH (with 'stayed' and 'missing') read by the live version", "branch", "live", true);
await swap("branch to branch", "branch", "branch", true);
for (const off of [20, 23.9, 24.1]) {
  console.log(`\n### the server is off for ${off} hours, then only the list answers; then 28.5 h more (E has no end)`); clock.now = NOW; clock.timers = [];
  for (const v of ["branch", "live"] as const) {
    clock.now = NOW; clock.timers = []; files = { A, E };
    const a = new App(v, "is", how, 5 * MIN); await a.turn(NOW); clock.now += 61_000; await a.flush(); await a.killHelper();
    clock.now = NOW + off * HOUR; await a.restart(clock.now); console.log("  from the disk", show(a));
    files = { A: null, E: null }; await a.turn(clock.now); console.log("  half         ", show(a));
    for (const h of [47.9, 48.1]) { clock.now = NOW + h * HOUR; await a.flush(); a.due = { at: 0, failures: 0 }; await a.turn(clock.now); console.log(`  ${h} h after `, show(a)); }
  }
}
console.log("\n### clocks");
for (const [what, at] of [["the clock is 50 s back at the start", -50_000], ["90 s back", -90_000], ["3 h back", -3 * HOUR], ["30 h fast", 30 * HOUR]] as const) {
  clock.now = NOW; clock.timers = []; files = { A, E };
  const a = new App("branch", "is", how, 5 * MIN); await a.turn(NOW); clock.now += 61_000; await a.flush(); await a.killHelper();
  const right = clock.now + 60_000;
  clock.now = right + at; await a.restart(clock.now); console.log(` ${what}: from the disk`, show(a));
  files = { A: null, E: null }; await a.turn(clock.now); console.log("    first round  ", show(a));
  clock.now = right + 5 * MIN; a.due = { at: 0, failures: 0 }; await a.turn(clock.now); console.log("    the clock is right again", show(a));
}
{
  clock.now = NOW; clock.timers = []; files = { A, E };
  const a = new App("branch", "is", how, 5 * MIN); await a.turn(NOW); clock.now += 5 * MIN; files = { A: null, E: null }; await a.killHelper(); clock.timers = []; 
  // Same process: a round with a clock five days ahead, and back.
  const b = new App("branch", "is", how, 5 * MIN); files = { A, E }; clock.now = NOW; await b.turn(NOW); files = { X: null };
  clock.now = NOW + 5 * 24 * HOUR; b.due = { at: 0, failures: 0 }; await b.turn(clock.now); console.log(" running, one round five days ahead", show(b));
  clock.now = NOW + 10 * MIN; b.due = { at: 0, failures: 0 }; await b.turn(clock.now); console.log(" and right again", show(b));
}
