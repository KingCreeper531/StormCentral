import { App, clock, type How } from "./app";
import { HOUR, MIN, Service, rng, xmlOf, zipOf, type Kind, type Msg, type Options } from "./world";

const KINDS: Record<string, Kind> = {
  is: { source: "is", semantics: "in-effect", lists: ["https://api.vedur.is/cap/v1/capbroker/active/feed/met"], base: "https://api.vedur.is/f", box: [-40, 58, 0, 71] },
  fi: { source: "fi", semantics: "in-effect", lists: ["https://alerts.fmi.fi/cap/feed/rss_en-GB.rss"], base: "https://alerts.fmi.fi/f", box: [16, 57.5, 33, 71] },
  ec: { source: "ec", semantics: "sent", lists: ["https://cap-sources.s3.amazonaws.com/ec-inamhi-es/rss.xml"], base: "https://cap-sources.s3.amazonaws.com/f", box: [-93, -6, -74, 3] },
  cm: { source: "cm", semantics: "sent", lists: ["https://cap-sources.s3.amazonaws.com/cm-meteo-fr/rss.xml", "https://cap-sources.s3.amazonaws.com/cm-meteo-en/rss.xml"], base: "https://cap-sources.s3.amazonaws.com/f", box: [7, 1, 17, 14] },
  de: { source: "de", semantics: "in-effect", lists: ["https://opendata.dwd.de/weather/alerts/cap/COMMUNEUNION_DWD_STAT/Z_CAP_C_EDZW_LATEST_PVW_STATUS_PREMIUMDWD_COMMUNEUNION_MUL.zip"], base: "zip:", box: [3, 46.8, 16, 56.5], zip: true },
};
import { sourceOf as src } from "@branch/world/sources";
if (process.env.IS_SENT) (src("is") as { lists: string }).lists = "sent";
const [kindName = "is", from = "0", count = "50", only = ""] = process.argv.slice(2);
const kind = KINDS[kindName]!;
const START = Date.parse("2026-12-20T00:00:00Z");
const total: Record<string, Record<string, number>> = { branch: {}, live: {} };
const examples: Record<string, string[]> = {};
const add = (v: string, what: string, n = 1) => void (total[v]![what] = (total[v]![what] ?? 0) + n);
const longest: Record<string, Record<string, number>> = { branch: {}, live: {} };
let currentSeed = 0;
const example = (v: string, what: string, text: () => string) => { const e = (examples[`${v} ${what}`] ??= []); if (e.length < 4 && !e.some((x) => x.startsWith(`seed ${currentSeed} `))) e.push(`seed ${currentSeed} ${text()}`); };

for (let seed = Number(from); seed < Number(from) + Number(count); seed++) {
  currentSeed = seed;
  const r = rng(seed * 7919 + 13);
  const o: Options = { refsLast: r.chance(0.4), caseMix: r.chance(0.3), sameUrl: kind.semantics === "in-effect" && !kind.zip && r.chance(0.1), cancelsListed: r.chance(0.5), silent: r.pick([0, 0.5, 1]), endless: r.pick([0, 0.1, 0.3]), several: r.pick([0, 0.3]), outages: r.int(8), dead: r.pick([0, 0.02, 0.1]), phases: r.chance(0.4), quiet: r.chance(0.3) };
  const LENGTH = 14 * HOUR;
  const service = new Service(kind, o, seed, START, START + LENGTH);
  if (process.env.ONLY_PLAIN && (o.sameUrl)) continue;
  if (process.env.TRACE) for (const m of service.msgs) console.error(m.id, m.type, `sent t+${((m.sent - START) / MIN).toFixed(0)}`, "refs", m.refs.join(","), m.infos.map((i) => `[r${i.region} d${i.danger} s${i.step} ${i.begins ? ((i.begins - START) / MIN).toFixed(0) : "-"}..${i.ends ? ((i.ends - START) / MIN).toFixed(0) : i.endless}]`).join(""), "replaced", m.replacedAt > 1e14 ? "-" : ((m.replacedAt - START) / MIN).toFixed(0), "dropped", m.withdrawnAt > 1e14 ? "-" : ((m.withdrawnAt - START) / MIN).toFixed(0), service.deadUrls.has(m.url) ? "dead" : "");
  const byUrl = (t: number, url: string) => service.at(url, t);
  const make = (v: "branch" | "live") => {
    const log = { served: new Map<string, { proc: number; at: number }>(), names: new Map<string, string[]>(), first: new Map<string, number>(), last: new Map<string, number>(), listAt: 0, proc: 0, body: new Map<string, string>(), displayed: new Map<string, number>(), overSince: new Map<string, number>() };
    const pending = new Map<string, string[]>();
    const how: How = async (url) => {
      const t = clock.now;
      if (service.answers(url, t) === "fail") throw new Error("timeout");
      const sick = service.answers(url, t) === "page";
      const at = kind.lists.indexOf(url);
      if (at >= 0) {
        if (sick) return { body: Buffer.from("<html><body>Sorry</body></html>"), tag: null };
        const names = service.names(at, t);
        pending.set(url, names.map((m) => m.url));
        if (kind.zip) {
          return { body: zipOf(names.map((m) => { const bad = service.answers(m.url, t) !== "ok"; if (!bad) { log.served.set(m.id, { proc: app.helperStarts, at: t }); log.body.set(m.url, m.id); } else log.body.delete(m.url); return Buffer.from(bad ? "<html>sorry</html>" : xmlOf(m, kind)); })), tag: new Date(t).toUTCString() };
        }
        return { body: Buffer.from(`<rss version="2.0"><channel><title>x</title>${names.map((m) => `<item><title>a</title><link>${m.url}</link><pubDate>${new Date(m.sent).toUTCString()}</pubDate></item>`).join("")}</channel></rss>`), tag: null };
      }
      if (sick) return { body: Buffer.from("<!DOCTYPE html><html></html>"), tag: null };
      const m = byUrl(t, url)!;
      log.served.set(m.id, { proc: app.helperStarts, at: t });
      log.body.set(url, m.id);
      return { body: Buffer.from(xmlOf(m, kind)), tag: null };
    };
    const app = new App(v, kind.source, how, 5 * MIN);
    return { v, app, log, pending };
  };
  const both = [make("branch"), make("live")];
  /** By a warning that was shown: what became of the reader first after that. */
  const d1 = new Set<string>();
  const lostBy = new Map<string, string>();
  const note = (b: (typeof both)[number], what: string) => { for (const k of b.log.displayed.keys()) if (!lostBy.has(b.v + k)) lostBy.set(b.v + k, what); };
  const events = rng(seed * 31 + 5);
  const restarts = events.pick([0, 0.004, 0.015]);
  for (const b of both) { clock.now = START; await b.app.restart(START); }
  for (let t = START; t < START + LENGTH; t += 20_000) {
    clock.now = t;
    const sample = (t - START) % (5 * MIN) === 0;
    const what = sample ? events.next() : 1;
    const crash = events.pick([undefined, undefined, "half", "norename"] as const);
    for (const b of both) {
      const { app, log, pending, v } = b;
      await app.flush();
      if (what < restarts) { note(b, clock.timers.some((x) => x.owner === app.owner) ? "server restarted, last minute not written" : "server restarted"); await app.restart(t, crash); add(v, "~restarts"); }
      else if (what < restarts * 1.5) { note(b, clock.timers.some((x) => x.owner === app.owner) ? "reader ended, last minute not written" : "reader ended"); await app.killHelper(crash); add(v, "~reader killed"); }
      pending.clear();
      const did = await app.turn(t);
      if (did && !("failed" in did.got)) {
        if (!did.again || pending.size) {
          log.listAt = t;
          for (const [list, urls] of pending) { log.names.set(list, urls); for (const u of urls) { if (!log.first.has(u)) log.first.set(u, t); log.last.set(u, t); } }
          // Contents in the reader's memory go with their address.
          const all = new Set([...log.names.values()].flat());
          for (const u of log.body.keys()) if (!all.has(u)) log.body.delete(u);
        }
        add(v, did.again ? "~looks" : "~rounds");
      } else if (did) add(v, "~failed rounds");
      const now = t;
      const tells = app.tells(now);
      const named = [...log.names.values()].flat();
      const mine = (id: string) => log.served.get(id)?.proc === app.helperStarts;
      /** Its address is in the last list, and what we hold for it is this very message, read by the process that runs now. */
      const holds = (u: string) => { const id = log.body.get(u); return !!id && mine(id); };
      const missingUrls = named.filter((u) => !holds(u));
      if (did && !("failed" in did.got) && missingUrls.length && tells === "whole") { add(v, "A. says WHOLE though a file is missing"); example(v, "A", () => `t+${(t - START) / MIN} min`); }
      if (process.env.TRACE && v === "branch" && did) { const id = process.env.TRACE.toLowerCase(); const g = did.got as never as { failed?: string; warnings?: { id: string; ends: string; begins: string; maybeWithdrawn?: true }[]; read: { unread: number }; stayed?: Record<string, number> }; console.error(`t+${((t - START) / MIN).toFixed(1)}`, did.again ? "look" : "round", g.failed ?? `unread ${g.read.unread} has ${JSON.stringify(g.warnings!.filter((w) => w.id.toLowerCase().includes(id)))} stayed ${Object.keys(g.stayed ?? {}).filter((k) => k.toLowerCase().includes(id))} all ${g.warnings!.map((w) => w.id.slice(3)).join(" ")}`, `missing ${missingUrls.map((u) => u.split("/").at(-1)).join(" ")}`); }
      if (!sample || !app.known) continue;
      add(v, "~samples");
      const Lt = app.kept ? app.known.read.readAt : log.listAt;
      const shown = app.shown(now);
      const keyOf = (id: string) => { const x = id.slice(kind.source.length + 1).toLowerCase(); return x.includes("#") ? x : `${x}#1`; };
      const shownKeys = new Map(shown.map((w) => [keyOf(w.id), w]));
      const truthNow = service.inEffect(now), truthThen = new Set(service.inEffect(Lt).map((x) => x.key));
      const truthKeys = new Set(truthNow.map((x) => x.key));
      const said = new Set(shown.flatMap((w) => w.where));
      for (const { m, key } of truthNow) {
        if (!truthThen.has(key)) continue; // came after the last list
        add(v, "~in effect");
        const w = shownKeys.get(key);
        if (w) {
          log.displayed.set(key, now); lostBy.delete(v + key);
          if (w.maybeWithdrawn) { const how = mine(m.id) && log.body.get(m.url) === m.id ? "D1. in effect, its file read, told as 'maybe withdrawn'" : (d1.has(v + key) ? "D2a. in effect, only staying, told as 'maybe withdrawn' since its file was still read" : "D2b. in effect, only staying, told as 'maybe withdrawn' only because it stays"); if (how.startsWith("D1")) d1.add(v + key); add(v, how); example(v, how.slice(0, 2), () => `t+${(t - START) / MIN} ${key}`); }
          continue;
        }
        const reRead = mine(m.id) && log.body.get(m.url) === m.id;
        const stale = !!log.body.get(m.url) && log.body.get(m.url) !== m.id;
        // Knowable only where a message that was read doesn't say otherwise: here nobody took it back, for it is in effect.
        if (reRead && !app.kept) { add(v, "B1. in effect, its file was read, NOT shown"); example(v, "B1", () => `t+${(t - START) / MIN} ${key}`); }
        else if (stale) add(v, "B4. in effect, not shown: the address had another message before");
        else if (log.displayed.has(key)) { const upd = (m.about ?? []).length; const wasKill = lostBy.get(v + key) ?? "?"; add(v, `B2. in effect, we HAD it, not shown (${wasKill})`); example(v, "B2", () => `t+${(t - START) / MIN} ${key} had until t+${(log.displayed.get(key)! - START) / MIN} tells ${tells}`); }
        else add(v, "B3. in effect, not shown, its file never came");
        const info = m.infos[Number(key.split("#")[1]) - 1]!;
        if (tells === "whole" && !said.has(`Region ${info.region}`)) { add(v, stale ? "C2. false NONE (the address had another message before)" : "C. false NONE"); if (!stale) example(v, "C", () => `t+${(t - START) / MIN} ${key}`); }
      }
      for (const [key, w] of shownKeys) {
        if (truthKeys.has(key)) { log.overSince.delete(key); continue; }
        if (truthThen.has(key) && !app.kept) continue; // ended after the last list
        const m = service.msgs.find((x) => key.startsWith(`${x.id.toLowerCase()}#`))!;
        const info = m.infos[Number(key.split("#")[1]) - 1]!;
        const since = Math.min(m.replacedAt, m.withdrawnAt, info.ends ?? Infinity);
        const low = m.id.toLowerCase();
        const takers = service.msgs.filter((x) => x.refs.some((q) => q.toLowerCase() === low) && log.served.has(x.id));
        const later = (x: Msg): Msg[] => x.by.flatMap((y) => [y, ...later(y)]);
        const doubt = w.maybeWithdrawn ? " (told as 'maybe withdrawn')" : "";
        const stale = !!log.body.get(m.url) && log.body.get(m.url) !== service.at(m.url, now)?.id;
        let why: string;
        if (info.ends != null && info.ends <= now) why = "E1. over by its own end, shown";
        else if (app.kept) why = "E8. an old list from the disk, told as old";
        else if (stale) why = "E7. the address has another message now";
        else if (takers.some((x) => mine(x.id))) why = "E2. taken back by a message this process READ, shown";
        else if (named.includes(m.url) && log.body.get(m.url) === m.id && mine(m.id) && m.replacedAt > now && kind.semantics === "sent") why = "E9. still in the 'sent' list, read, without an end: nobody says that it's over";
        else if (!missingUrls.length) why = "E3. not in a list that was read WHOLE, shown";
        else if (takers.length) why = "E4. taken back by a message read BEFORE a restart, shown again";
        else if (later(m).some((x) => mine(x.id))) why = "E5. a later update of its update was read, shown";
        else if (kind.semantics === "in-effect" && !named.includes(m.url) && missingUrls.every((u) => (log.first.get(u) ?? 0) <= (log.last.get(m.url) ?? 0))) why = "E6a. gone from an 'in effect' list, all that is missing stood beside it before, shown";
        else why = "E6b. replaced, withdrawn or cancelled, nothing that was read says so";
        const besides = takers.filter((x) => x.infos.some((_, i) => shownKeys.has(`${x.id.toLowerCase()}#${i + 1}`)));
        if (besides.length && !app.kept) { add(v, "F. the old one stands beside its own update that is shown too" + doubt); example(v, "F", () => `t+${(t - START) / MIN} ${key} beside ${besides.map((x) => x.id)}`); }
        add(v, why + doubt);
        const h = (now - since) / HOUR;
        const L = longest[v]!;
        if (h > (L[why] ?? 0)) L[why] = h;
        example(v, why.slice(0, 3).trim().replace(".", ""), () => `t+${(t - START) / MIN} ${key} over for ${h.toFixed(1)} h, type ${m.type}, missing ${missingUrls.length}`);
      }
    }
  }
}
const all = [...new Set([...Object.keys(total.branch!), ...Object.keys(total.live!)])].sort();
console.log(JSON.stringify({ kind: kindName, from, count, total, longest, examples: only ? examples : Object.fromEntries(Object.entries(examples).filter(([k]) => /^branch (A|B1|B2|C|D1|D2|F|E1|E2|E3|E4)$/.test(k))) }));
if (process.stderr.isTTY || process.env.SHOW) for (const k of all) console.error(k.padEnd(100), String(total.branch![k] ?? 0).padStart(9), String(total.live![k] ?? 0).padStart(9));
if (process.env.SHOW) { console.error("longest h", longest); console.error(Object.fromEntries(Object.entries(examples).filter(([k]) => k.startsWith("branch")))); }
