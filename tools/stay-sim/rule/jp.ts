import { App, clock, type How } from "./app";
import { HOUR, MIN, hash, rng } from "./world";
const FEED = { url: "https://www.data.jma.go.jp/developer/xml/feed/extra.xml", week: "https://www.data.jma.go.jp/developer/xml/feed/extra_l.xml", files: "https://www.data.jma.go.jp/developer/xml/data/" };
const START = Date.parse("2026-12-20T00:00:00Z"), LENGTH = 30 * HOUR;
const OFFICES: Record<string, string[]> = { "014100": ["0122300", "0166100"], "180000": ["1820500", "1820100"], "100000": ["1020100", "1020200"] };
const KINDS: Record<string, string[]> = { VPWW57: ["レベル２高潮注意報", "レベル３高潮警報", "レベル４高潮危険警報"], VPWW61: ["雷注意報", "強風注意報", "暴風警報"] };
interface F { key: string; stamp: string; at: number; sort: "real" | "test" | "withdraws"; state: { name: string; areas: string[] }[]; url: string; name: string }
const stampOf = (t: number) => new Date(t).toISOString().replace(/[-:T]/g, "").slice(0, 14);
const xml = (f: F) => {
  const areas = OFFICES[f.key.split("_")[1]!]!;
  const items = areas.map((a) => { const on = f.state.filter((s) => s.areas.includes(a)); return `<Item>${on.length ? on.map((s) => `<Kind><Name>${s.name}</Name><Status>発表</Status></Kind>`).join("") : "<Kind><Status>発表警報・注意報はなし</Status></Kind>"}<Area><Name>${a}</Name><Code>${a}</Code></Area></Item>`; }).join("");
  return `<?xml version="1.0"?><Report><Control><Title>x</Title><Status>${f.sort === "test" ? "試験" : "通常"}</Status></Control><Head><Title>t</Title><ReportDateTime>${new Date(f.at).toISOString()}</ReportDateTime><InfoType>${f.sort === "withdraws" ? "取消" : "発表"}</InfoType><Headline><Text>x</Text></Headline></Head><Body>${f.sort === "withdraws" ? "" : `<Warning type="気象警報・注意報（市町村等）">${items}</Warning>`}</Body></Report>`;
};
const [from = "0", count = "30"] = process.argv.slice(2);
const total: Record<string, Record<string, number>> = { branch: {}, live: {} };
const ex: Record<string, string[]> = {};
for (let seed = Number(from); seed < Number(from) + Number(count); seed++) {
  const r = rng(seed * 104729 + 7);
  const files: F[] = [];
  const odd = r.pick([0, 0.05, 0.2]);
  for (const office of Object.keys(OFFICES)) for (const kind of Object.keys(KINDS)) {
    let t = START - 100 * HOUR * r.next();
    while (t < START + LENGTH) {
      const state = KINDS[kind]!.flatMap((name) => { const a = OFFICES[office]!.filter(() => r.chance(0.3)); return a.length ? [{ name, areas: a }] : []; });
      const at = Math.floor(t / 1000) * 1000, key = `${kind}_${office}`, stamp = stampOf(at), name = `${stamp}_0_${key}`;
      files.push({ key, stamp, at, sort: r.chance(odd) ? r.pick(["test", "withdraws"] as const) : "real", state: r.chance(0.3) ? [] : state, url: `${FEED.files}${name}.xml`, name });
      t += r.span(0.1, 8) * HOUR;
    }
  }
  const outages = Array.from({ length: r.int(7) }, () => { const a = r.span(START, START + LENGTH); return { from: a, to: a + r.span(0.05, 4) * HOUR, p: r.pick([0.3, 0.7, 1]), sticky: r.chance(0.5) }; });
  const sick = (url: string, t: number) => outages.some((o) => t >= o.from && t < o.to && hash(`${seed} ${url} ${o.sticky ? o.from : Math.floor(t / 20_000)}`) < o.p * (url.startsWith(FEED.files) ? 1 : 0.4));
  const offAt = r.chance(0.3) ? START + r.span(2, 8) * HOUR : 0, offFor = r.span(1, 22) * HOUR; // the server is off for a while
  const make = (v: "branch" | "live") => {
    const log = { served: new Map<string, number>(), named: [] as F[], listAt: 0, displayed: new Set<string>() };
    const how: How = async (url) => {
      const t = clock.now;
      if (sick(url, t)) { if (hash(url + seed) < 0.3) return { body: Buffer.from("<html></html>"), tag: null }; throw new Error("timeout"); }
      if (url === FEED.url || url === FEED.week) {
        const now = files.filter((f) => (url === FEED.url ? f.at <= t && f.at > t - 10 * HOUR : f.at <= t - HOUR && f.at > t - 7 * 24 * HOUR));
        log.listAt = t;
        return { body: Buffer.from(`<feed xmlns="x">${now.map((f) => `<entry><id>${f.url}</id></entry>`).join("")}<entry><id>${FEED.files}${stampOf(url === FEED.url ? t - 10 * HOUR : t - 7 * 24 * HOUR)}_0_VPFJ50_010000.xml</id></entry></feed>`), tag: null };
      }
      const f = files.find((x) => x.url === url)!;
      log.served.set(f.name, app.helperStarts);
      return { body: Buffer.from(xml(f)), tag: null };
    };
    const app = new App(v, "jp", how, 3 * MIN);
    return { v, app, log };
  };
  const both = [make("branch"), make("live")];
  const events = rng(seed * 17 + 3);
  const p = events.pick([0, 0.004, 0.02]);
  clock.now = START;
  for (const b of both) await b.app.restart(START);
  for (let t = START; t < START + LENGTH; t += 20_000) {
    clock.now = t;
    const off = t >= offAt && t < offAt + offFor && !!offAt;
    const sample = (t - START) % (5 * MIN) === 0;
    const what = sample ? events.next() : 1;
    const crash = events.pick([undefined, undefined, "half", "norename"] as const);
    for (const { v, app, log } of both) {
      const add = (k: string) => void (total[v]![k] = (total[v]![k] ?? 0) + 1);
      if (off) { if (app.ask) { await app.killHelper(crash); app.known = null; } continue; }
      if (!app.ask && offAt && t >= offAt + offFor && t < offAt + offFor + 20_000) { await app.restart(t); add("~started after being off"); }
      await app.flush();
      if (what < p) { await app.restart(t, crash); add("~restarts"); } else if (what < p * 1.5) await app.killHelper(crash);
      const did = await app.turn(t);
      if (!sample || !app.known || !did && false) continue;
      add("~samples");
      if (app.kept) { add("~from the disk, told as old"); continue; }
      const Lt = app.known.read.readAt, whole = app.tells(t) === "whole";
      const shown = new Map<string, { name: string; where: string; w: { maybeWithdrawn?: true }; stamp: string }[]>();
      for (const w of app.shown(t)) { const [, key, stamp] = /^jp:([A-Z0-9]+_\d+)_(\d{14})#/.exec(w.id)!; shown.set(key!, [...(shown.get(key!) ?? []), { name: w.names.ja!, where: w.where.join("|"), w, stamp: stamp! }]); }
      for (const office of Object.keys(OFFICES)) for (const kind of Object.keys(KINDS)) {
        const key = `${kind}_${office}`;
        const named = files.filter((f) => f.key === key && f.at <= Lt && f.at > Lt - 7 * 24 * HOUR);
        const later = files.some((f) => f.key === key && f.at > Lt && f.at <= t);
        if (later) continue;
        const last = named.filter((f) => f.sort === "real").at(-1);
        const after = last ? named.filter((f) => f.at > last.at && f.sort === "withdraws").length : 0;
        const mine = shown.get(key) ?? [];
        if (process.env.KEY === key && did) console.error(v, `t+${((t - START) / MIN).toFixed(0)}`, did.again ? "look" : "round", "failed" in did.got ? did.got.failed : `unread ${did.got.read.unread}`, "shown", mine.map((m) => m.stamp + m.name + (m.w.maybeWithdrawn ? "?" : "")).join(" "), "named", named.slice(-4).map((f) => f.stamp + " " + f.sort + " " + (log.served.get(f.name) ?? "-") + (f.state.length ? "" : " empty")).join(" | "), "proc", app.helperStarts);
        const truth = last?.state ?? [];
        // Of the newest first, down to the last real one: all of them have to be read to know.
        const chain = last ? named.filter((f) => f.at >= last.at) : named;
        const readAll = chain.every((f) => log.served.get(f.name) === app.helperStarts);
        const readBefore = chain.every((f) => log.served.has(f.name));
        const stamp = last?.stamp;
        for (const s of truth) {
          add("~in effect");
          const have = mine.find((m) => m.name === s.name && m.stamp === stamp);
          const id = `${key} ${stamp} ${s.name}`;
          if (have) { log.displayed.add(id); if (have.w.maybeWithdrawn && !after) add("D. in effect, 'maybe withdrawn' though nothing took it back"); if (!have.w.maybeWithdrawn && after) add(readAll ? "D3. taken back by a file that was READ, shown without a doubt" : "D4. taken back, not known"); continue; }
          const same = mine.find((m) => m.name === s.name);
          if (readAll) { add("B1. in effect, its file was read, NOT shown"); (ex[`${v} B1`] ??= []).push(`${seed} t+${(t - START) / MIN} ${id}`); }
          else if (log.displayed.has(id)) { add("B2. in effect, we HAD it, not shown"); (ex[`${v} B2`] ??= []).push(`${seed} t+${(t - START) / MIN} ${id}`); }
          else add(same ? "~B3a. its newest file never came; the same kind from an older file is shown" : "B3b. in effect, not shown, its file never came");
          if (whole) { add("C. in effect, not shown, and the country is called WHOLE"); (ex[`${v} C`] ??= []).push(`${seed} t+${(t - START) / MIN} ${id}`); }
        }
        for (const m of mine) if (m.stamp !== stamp) {
          add(readAll ? "E2. replaced by a file that this process read, shown" : readBefore ? "E4. replaced by a file read before a restart, shown" : "E6. replaced, the newer file never came");
          if (whole) { add("E3. replaced, shown, and the country is called WHOLE"); (ex[`${v} E3`] ??= []).push(`${seed} t+${(t - START) / MIN} ${key} ${m.stamp} instead of ${stamp}`); }
        }
      }
    }
  }
}
const all = [...new Set([...Object.keys(total.branch!), ...Object.keys(total.live!)])].sort();
for (const k of all) console.log(k.padEnd(90), String(total.branch![k] ?? 0).padStart(9), String(total.live![k] ?? 0).padStart(9));
for (const [k, e] of Object.entries(ex)) console.log(k, [...new Set(e.map((x) => x.split(" ")[0]))].length, "histories", e.slice(0, 4));
