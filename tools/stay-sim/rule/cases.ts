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
const A = ice("A", { sent: "2026-12-29T21:00:00-00:00" }), B = ice("B", { refs: ["A"], sent: "2026-12-29T22:00:00-00:00", color: "Orange" }), C = ice("C", { type: "Cancel", refs: ["A"], sent: "2026-12-29T22:30:00-00:00" });
await scene("1a. 'sent' list: A, then its update B, both read. Restart. A's file comes, B's doesn't", "ec", async (s) => { await s.step("A and B read", { A, B }); await s.restart(); await s.step("A comes, B doesn't", { A, B: null }); await s.step("still", { A, B: null }); });
await scene("1b. 'sent' list: A and its cancellation C, both read. Restart. A's file comes, C's doesn't", "ec", async (s) => { await s.step("A and C read", { A, C }); await s.restart(); await s.step("A comes, C doesn't", { A, C: null }); });
await scene("1c. the same when only the reader's process ended", "ec", async (s) => { await s.step("A and C read", { A, C }); await s.endReader(); await s.step("A comes, C doesn't", { A, C: null }); });
await scene("2. Iceland: a new warning, then the reader's process ends before it was written; its file doesn't come the next time", "is", async (s) => { await s.step("A", { A }); await s.step("A and N", { A, N: ice("N", { place: "Westfjords", color: "Red" }) }); await s.endReader(false); await s.step("N's file doesn't come", { A, N: null }); });
await scene("2b. the same with a server restart", "is", async (s) => { await s.step("A", { A }); await s.step("A and N", { A, N: ice("N", { place: "Westfjords", color: "Red" }) }); await s.restart(false); await s.step("N's file doesn't come", { A, N: null }); });
await scene("3. Iceland's list is empty for a moment (as on Dec 29), then names A again whose file doesn't come", "is", async (s) => { await s.step("A", { A }); await s.step("empty list", {}); await s.restart(); await s.step("A named again, its file doesn't come", { A: null }); });
const Y = ice("Y", { from: "2026-12-30T10:00:00-00:00", to: "2026-12-30T17:00:00-00:00" }), O1 = ice("O1", { from: "2026-12-30T17:00:00-00:00", to: "2026-12-30T22:00:00-00:00", color: "Orange" }), O3 = ice("O3", { refs: ["O2"], sent: "2026-12-29T23:00:00-00:00", from: "2026-12-30T17:00:00-00:00", to: "2026-12-30T23:00:00-00:00", color: "Orange" });
await scene("4. Iceland: yellow phase Y and orange phase O1 of the same region. O1 becomes O2 (never seen), then O3. After a restart Y's file doesn't come, though the list names it", "is", async (s) => { await s.step("both", { Y, O1 }); await s.restart(); await s.step("O3 comes, Y doesn't", { Y: null, O3 }); });
await scene("4b. Iceland, or Norway: the yellow phase is cancelled, the Cancel stands in the list, the yellow one doesn't any more", "is", async (s) => { await s.step("both", { Y, O1 }); await s.step("Cancel of Y (read before)", { O1, C: ice("C", { type: "Cancel", refs: ["Y"], sent: "2026-12-29T23:00:00-00:00" }) }); });
await scene("5. Iceland: X never answers from the first list on. A is taken from the list ('active')", "is", async (s) => { await s.step("A read, X missing", { A, X: null }); await s.step("A gone from the list, X still missing", { X: null }); await s.step("20 h later, the last minutes of A", { X: null }, Date.parse("2026-12-30T21:55:00Z")); await s.step("A's end", { X: null }, Date.parse("2026-12-30T22:00:00Z")); });
await scene("5b. the same, A without an end", "is", async (s) => { await s.step("A read, X missing", { A: ice("A", { to: null }), X: null }); await s.step("A gone from the list", { X: null }); await s.step("47 h later", { X: null }, NOW + 47 * HOUR); await s.step("49 h later", { X: null }, NOW + 49 * HOUR); });
await scene("6a. Iceland: A's update B is named, its file doesn't come; then it does", "is", async (s) => { await s.step("A", { A }); await s.step("B doesn't come", { B: null }); await s.step("B comes", { B }); });
await scene("6b. Iceland: A's cancellation is named, its file doesn't come; then it does", "is", async (s) => { await s.step("A", { A }); await s.step("C doesn't come", { C: null }); await s.step("C comes, X doesn't", { C, X: null }); });
await scene("6c. Iceland: A is taken from the list without a word (cancelled), all else read", "is", async (s) => { await s.step("A, O", { A, O1 }); await s.step("A gone", { O1 }); });
await scene("7. A, its update B never came, B's cancellation C names only B", "is", async (s) => { await s.step("A", { A }); await s.step("B doesn't come", { B: null }); await s.step("C (names B) read, X missing", { C: ice("C", { type: "Cancel", refs: ["B"], sent: "2026-12-29T23:00:00-00:00" }), X: null }); });
await scene("8. A replaced by two (east stays in U1, north in U2), only U1's file comes", "is", async (s) => { await s.step("A", { A }); await s.step("U1 read, U2 missing", { U1: ice("U1", { refs: ["A"], sent: "2026-12-29T23:00:00-00:00", place: "East fjords" }), U2: null }); });
await scene("9. 'sent' list: A read, its update B read; then the list is cut and names A no more; something is missing", "ec", async (s) => { await s.step("A", { A }); await s.step("A, B", { A, B }); await s.step("B's file is named, X missing", { B, X: null }); });

const O2b = ice("O2", { refs: ["O1"], sent: "2026-12-29T22:30:00-00:00", from: "2026-12-30T17:00:00-00:00", to: "2026-12-30T23:00:00-00:00", color: "Orange" });
await scene("10. Iceland, no restart: yellow Y and orange O1, all read; O1 becomes O2, read; then Y is updated and that file doesn't come yet", "is", async (s) => { await s.step("both", { Y, O1 }); await s.step("O1 -> O2, all read", { Y, O2: O2b }); await s.step("Y -> Y2, not there yet", { O2: O2b, Y2: null }); });
const RY = ice("RY", { from: "2026-12-30T10:00:00-00:00", to: "2026-12-30T17:00:00-00:00", color: "Red" });
await scene("10b. the same, the red phase stays and the yellow one after it had been updated", "is", async (s) => { const y1 = ice("Y1", { from: "2026-12-30T17:00:00-00:00", to: "2026-12-30T22:00:00-00:00" }), y2 = ice("Y2", { refs: ["Y1"], sent: "2026-12-29T22:30:00-00:00", from: "2026-12-30T17:00:00-00:00", to: "2026-12-30T23:00:00-00:00" }); await s.step("both", { RY, y1 }); await s.step("Y1 -> Y2, all read", { RY, y2 }); await s.restart(); await s.step("red's file doesn't come after the restart, though it's named", { RY: null, y2 }); });
