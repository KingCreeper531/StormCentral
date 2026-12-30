import { crc32 } from "node:zlib";
/** A made-up service with a history of messages: what is true at each moment, what its list names, and which files answer. */
export const MIN = 60_000, HOUR = 60 * MIN;
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, int: (n: number) => Math.floor(next() * n), chance: (p: number) => next() < p, pick: <T>(xs: readonly T[]) => xs[Math.floor(next() * xs.length)]!, span: (a: number, b: number) => a + next() * (b - a) };
}
export const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15; return (h >>> 0) / 4294967296; };

export interface Info { region: number; danger: number; begins: number | null; ends: number | null; step: number; endless: "none" | "bad" | null; clear?: boolean }
export interface Msg { id: string; type: "Alert" | "Update" | "Cancel"; sent: number; refs: string[]; about: Msg[]; infos: Info[]; url: string; list: number; replacedAt: number; withdrawnAt: number; listedUntil: number; thread: number; by: Msg[] }
export interface Kind { source: string; semantics: "sent" | "in-effect"; lists: string[]; base: string; box: readonly [number, number, number, number]; zip?: boolean }
export interface Options { refsLast: boolean; caseMix: boolean; sameUrl: boolean; cancelsListed: boolean; silent: number; endless: number; several: number; outages: number; dead: number; phases: boolean; quiet?: boolean }

const SHOWN = 1e15;
export class Service {
  msgs: Msg[] = [];
  private n = 0;
  events: { t: number }[] = [];
  outages: { from: number; to: number; p: number; sticky: boolean }[] = [];
  deadUrls = new Map<string, number>();
  constructor(public kind: Kind, public o: Options, public seed: number, public from: number, public to: number) {
    const r = rng(seed);
    // Begins a day before we look.
    let t = from - 30 * HOUR;
    while (t < to) {
      t += r.span(0.05, o.quiet ? 6 : 2.5) * HOUR;
      this.step(r, t);
    }
    for (let k = 0; k < o.outages; k++) { const a = r.span(from, to); this.outages.push({ from: a, to: a + r.span(0.02, 3) * HOUR, p: r.pick([0.3, 0.6, 0.9, 1]), sticky: r.chance(0.5) }); }
  }
  private info(r: ReturnType<typeof rng>, t: number): Info {
    const begins = r.chance(0.5) ? t + r.span(0.5, 20) * HOUR : null;
    const endless = r.chance(this.o.endless) ? r.pick(["none", "bad"] as const) : null;
    return { region: r.int(5), danger: r.int(2), begins, ends: endless ? null : Math.round(((begins ?? t) + r.span(0.5, 30) * HOUR) / 1000) * 1000, step: 1 + r.int(3), endless };
  }
  private msg(type: Msg["type"], t: number, infos: Info[], about: Msg[], thread: number, r: ReturnType<typeof rng>, sameAs?: Msg): Msg {
    const id = `Msg-${this.seed}-${++this.n}`;
    const chain = new Set<Msg>();
    const add = (m: Msg) => { if (chain.has(m)) return; chain.add(m); if (!this.o.refsLast) m.about.forEach(add); };
    about.forEach(add);
    const mix = (s: string) => (this.o.caseMix ? (r.chance(0.5) ? s.toUpperCase() : s.toLowerCase()) : s);
    const sent = Math.floor(t / 1000) * 1000;
    const list = about[0]?.list ?? r.int(this.kind.lists.length);
    const m: Msg = { id, type, sent, refs: [...chain].map((x) => mix(x.id)), about, infos, url: sameAs?.url ?? `${this.kind.base}/${id}.xml`, list, replacedAt: SHOWN, withdrawnAt: SHOWN, listedUntil: SHOWN, thread, by: [] };
    for (const a of about) { a.replacedAt = Math.min(a.replacedAt, sent); a.by.push(m); }
    // Unclear ends: the service itself drops them after a while, or replaces them.
    if (infos.some((i) => i.endless)) m.withdrawnAt = Math.max(...infos.map((i) => i.begins ?? sent), sent) + r.span(1, 40) * HOUR;
    this.msgs.push(m);
    if (r.chance(this.o.dead)) this.deadUrls.set(m.url, r.chance(0.5) ? sent + r.span(0.01, 4) * HOUR : SHOWN);
    return m;
  }
  private live(t: number) { return this.msgs.filter((m) => m.type !== "Cancel" && this.standing(m, t) && m.infos.some((i) => i.ends == null || i.ends > t)); }
  private step(r: ReturnType<typeof rng>, t: number) {
    const live = this.live(t);
    const what = r.next();
    if (!live.length || what < 0.35) {
      const infos = Array.from({ length: r.chance(this.o.several) ? 2 + r.int(2) : 1 }, () => this.info(r, t));
      const m = this.msg("Alert", t, infos, [], ++this.n, r);
      // A graver phase after the first, of the same places and danger, as a message of its own.
      if (this.o.phases && r.chance(0.5) && infos[0]!.ends) this.msg("Alert", t + 1000, [{ ...infos[0]!, begins: infos[0]!.ends, ends: infos[0]!.ends + r.span(1, 10) * HOUR, step: 3, endless: null }], [], ++this.n, r);
      return;
    }
    const m = r.pick(live);
    if (what < 0.72) {
      const change = (i: Info): Info => { const ends = i.ends == null ? (r.chance(0.5) ? t + r.span(1, 20) * HOUR : null) : Math.max(t + 5 * MIN, i.ends + r.span(-10, 10) * HOUR); return { ...i, ends: ends && Math.round(ends / 1000) * 1000, endless: ends == null ? i.endless : null, begins: i.begins && i.begins > t && (ends == null || i.begins < ends) ? i.begins : null, step: r.chance(0.5) ? 1 + r.int(3) : i.step, region: r.chance(0.2) ? r.int(5) : i.region }; };
      const sort = r.next();
      if (sort < 0.15) {
        // One replaced by two.
        const infos = m.infos.map(change);
        this.msg("Update", t, infos, [m], m.thread, r);
        this.msg("Update", t + 1000, [{ ...change(m.infos[0]!), region: r.int(5) }], [m], m.thread, r);
      } else if (sort < 0.3 && live.length > 1) {
        const other = r.pick(live.filter((x) => x !== m && x.list === m.list).concat(m));
        this.msg("Update", t, [...m.infos, ...(other === m ? [] : other.infos)].slice(0, 4).map(change), other === m ? [m] : [m, other], m.thread, r);
      } else this.msg("Update", t, m.infos.map(change), [m], m.thread, r, this.o.sameUrl && r.chance(0.5) ? m : undefined);
    } else if (r.chance(this.o.silent) && this.kind.semantics === "in-effect") m.withdrawnAt = Math.min(m.withdrawnAt, t);
    else { const c = this.msg("Cancel", t, [], [m], m.thread, r); c.listedUntil = this.kind.semantics === "in-effect" ? (this.o.cancelsListed ? t + 3 * HOUR : 0) : SHOWN; }
  }
  /** Neither replaced, nor taken back, nor silently dropped. */
  standing(m: Msg, t: number) { return m.sent <= t && t < m.replacedAt && t < m.withdrawnAt; }
  inEffect(t: number): { m: Msg; i: number; key: string }[] {
    return this.msgs.flatMap((m) => (m.type === "Cancel" || !this.standing(m, t) ? [] : m.infos.flatMap((x, i) => (x.ends != null && x.ends <= t ? [] : [{ m, i, key: `${m.id.toLowerCase()}#${i + 1}` }]))));
  }
  /** What a list names now. */
  names(list: number, t: number): Msg[] {
    const of = this.msgs.filter((m) => m.sent <= t && m.list === list);
    if (this.kind.semantics === "sent") return of.filter((m) => t - m.sent < 6 * 24 * HOUR).sort((a, b) => b.sent - a.sent).slice(0, 80);
    return of.filter((m) => (m.type === "Cancel" ? t < m.listedUntil : this.standing(m, t) && m.infos.some((x) => x.ends == null || x.ends > t))).sort((a, b) => b.sent - a.sent);
  }
  /** What stands at an address now: with the same address for a new message, that one. */
  at(url: string, t: number): Msg | undefined { return this.msgs.filter((m) => m.url === url && m.sent <= t).at(-1); }
  answers(url: string, t: number): "ok" | "fail" | "page" {
    const sick = hash(`page ${this.seed} ${url}`) < 0.25 ? "page" : "fail";
    const dead = this.deadUrls.get(url);
    if (dead && t < dead) return sick;
    for (const o of this.outages) if (t >= o.from && t < o.to && hash(`${this.seed} ${url} ${o.sticky ? o.from : Math.floor(t / 20_000)}`) < o.p * (this.kind.lists.includes(url) ? 0.4 : 1)) return sick;
    return "ok";
  }
}
const DANGERS = [["Snow storm", "Weather Warning: Snow Storm"], ["Wind", "Weather Warning: Wind"]] as const;
const iso = (t: number) => new Date(t).toISOString().replace(/\.\d+Z$/, "-00:00").replace(/\.000Z$/, "-00:00");
export function xmlOf(m: Msg, kind: Kind): string {
  const [w, s, e] = kind.box;
  const step = Math.min(3, (e - w) / 8);
  const info = (x: Info) => {
    const [lon, lat] = [w + step * (x.region + 1), s + 2];
    const poly = [[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]].map(([a, b]) => `${(lat + b!).toFixed(2)},${(lon + a!).toFixed(2)}`).join(" ");
    const [code, event] = DANGERS[x.danger]!;
    return `<info><language>en-US</language><category>Met</category><event>${event}</event><urgency>Future</urgency><severity>${["Minor", "Moderate", "Severe", "Extreme"][x.step]}</severity><certainty>Likely</certainty><eventCode><valueName>alertType</valueName><value>${code}</value></eventCode>${x.begins ? `<onset>${iso(x.begins)}</onset>` : ""}${x.endless === "bad" ? `<expires>${iso(m.sent - 40 * 24 * HOUR)}</expires>` : x.ends ? `<expires>${iso(x.ends)}</expires>` : ""}<headline>H ${m.id}</headline><description>D</description><parameter><valueName>Color</valueName><value>${["", "Yellow", "Orange", "Red"][x.step]}</value></parameter><area><areaDesc>Region ${x.region}</areaDesc><polygon>${poly}</polygon></area></info>`;
  };
  return `<?xml version="1.0"?><alert xmlns="urn:oasis:names:tc:emergency:cap:1.2"><identifier>${m.id}</identifier><sender>x</sender><sent>${iso(m.sent)}</sent><status>Actual</status><msgType>${m.type}</msgType><scope>Public</scope>${m.refs.length ? `<references>${m.refs.map((r) => `x,${r},${iso(m.sent)}`).join(" ")}</references>` : ""}${m.type === "Cancel" ? `<info><event>${DANGERS[m.about[0]!.infos[0]!.danger]![1]}</event><area><areaDesc>Region ${m.about[0]!.infos[0]!.region}</areaDesc></area></info>` : m.infos.map(info).join("")}</alert>`;
}
/** A zip without packing. */
export function zipOf(files: Buffer[]): Buffer {
  const parts: Buffer[] = [], table: Buffer[] = [];
  let at = 0;
  files.forEach((f, i) => {
    const name = Buffer.from(`f${i}.xml`);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt32LE(f.length, 18); h.writeUInt32LE(f.length, 22); h.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt32LE(crc32(f), 16); c.writeUInt32LE(f.length, 20); c.writeUInt32LE(f.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, name, f); table.push(c, name); at += 30 + name.length + f.length;
  });
  const size = table.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(size, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...table, end]);
}
