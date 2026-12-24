/**
 * Watches the National Weather Service for new warnings and wakes the phones near them, a minute or two after one is
 * issued. The phones decide by themselves whether it is for one of their places, and go on checking by themselves too:
 * whatever goes wrong here, a warning comes later, not never.
 *
 * Every 5 seconds it asks for the messages of the last 15 minutes (news.ts says which are news), and every 10 minutes
 * for the full list, to find what that missed. What it told about is on the disk before anything is sent, with what
 * hasn't been handed over yet: after a restart in between, that is decided anew. A phone that gets the same warning
 * twice shows it once.
 *
 * Browsers can't check by themselves while they're closed. So they are also told when a warning ends at another time
 * (`noteChanges`), one that nobody has opened for weeks is asked for a sign before its registration runs out.
 */
import { appendFile, mkdir, rename, stat } from "node:fs/promises";
import path from "node:path";
import { HttpError } from "../../api/http";
import { trueNow } from "../../feeds/true-time";
import { JsonFile } from "./files";
import { eventOf } from "../../alerting/told";
import { ownServer, pushFolder, pushKeys, pushMode, pushTest, pushWeb } from "./keys";
import { cutNews, forgetEnded, inForce, isWarning, kindBit, noteChanges, noteNews, packNews, readMessage, type Change, type Message, type News, type NwsMessage, type StillOn, type ToldAreas } from "./news";
import { dayOf, inBrowser, Registrations, removeFile, removeOld, type Registration } from "./registrations";
import { PushSender, type Outcome, type Phone } from "./send";
import { bigOf, grownIn, isSmall, smallSquaresOf } from "./squares";
import { weather, type Weather } from "./weather";

const POLL_MS = 5_000;
/** Messages can reach the list minutes after the time they carry. */
const LOOK_BACK_MS = 15 * 60_000;
const FULL_LIST_MS = 10 * 60_000;
/** Only this server changes the registrations, so what the database has is only looked at to be sure. */
const REGISTRATIONS_MS = 60 * 60_000;
const OTHERS_MS = 15_000;
const LATE_MS = 60_000;
/** A test is kept so long for a phone that can't be reached: one that comes late says more than one that never does. */
const TEST_KEPT_MS = 10 * LATE_MS;
/** Whoever asked for a test waits no longer than this to hear what the push service said. */
const TEST_ANSWER_MS = 10_000;
const DAY_MS = 86_400_000;
/** Months of notes about delays. */
const MAX_NOTES = 5_000_000;
/** Zones are redrawn twice a year or so. */
const ZONE_DAYS = 30;
/** A big winter storm is for hundreds at once. */
const ZONES_AT_ONCE = 8;
const ZONE_AGAIN_MS = 20_000;

interface Saved {
  /** When the messages were last asked for. */
  cursor: number;
  told: ToldAreas;
  /** Events told about in `told` whose messages aren't all handed over. */
  unsent: string[];
  /** For browsers: what still goes on, and how it was before the changes that aren't all handed over. */
  on?: StillOn;
  before?: StillOn;
  /** When quiet browsers were last asked for a sign, in days since 1970. */
  asked?: number;
}

/** Zones as they're kept: the big squares, and of each which of its 25 small ones, one bit each. */
interface Zone {
  day: number;
  squares: string[];
  parts?: number[];
}
const ALL_PARTS = 2 ** 25 - 1;

function keptAs(day: number, all: readonly string[]): Zone {
  const parts = new Map(all.filter((s) => !isSmall(s)).map((s) => [s, 0]));
  for (const s of all) if (isSmall(s)) parts.set(bigOf(s), (parts.get(bigOf(s)) ?? 0) | (1 << Number(s.split(":")[2])));
  return { day, squares: [...parts.keys()], parts: [...parts.values()] };
}

const smallIn = ({ squares, parts }: Zone) => squares.flatMap((s, i) => Array.from({ length: 25 }, (_, n) => n).filter((n) => (parts?.[i] ?? ALL_PARTS) & (1 << n)).map((n) => `${s}:${n}`));

/** Quiet for so many days: asked for a sign, on each of these days until there is one. Forgotten after sixty (registrations.ts). */
const QUIET_DAYS = [45, 50, 55];
/** Not before this hour of the day (UTC): late morning in the East, morning in the West. */
const ASK_FROM_HOUR = 17;

/** To be handed over to the push services, as soon as it is known whom to. */
interface Waiting {
  news: News | Change;
  /** Only a correction, for browsers: this is how it was before. */
  before?: StillOn[string];
  text: string;
  /** The kind of warning, as in a registration. */
  kind: number;
  warning: boolean;
  squares: string[];
  codes: string[];
  /** All its squares, once it is being handed over. */
  area?: Set<string>;
  /** Zones that were asked for and only have big squares, from before there were small ones: then those have to do. */
  whole?: Set<string>;
  /** Not tried before this: some of its zones couldn't be drawn. */
  again: number;
}

export interface PushState {
  /** late: no answer from the NWS for a minute. failing: push services refuse more than they take. */
  state: "off" | "recording" | "on" | "late" | "failing";
  /** Phones registered, and how many there is room for. */
  phones?: { now: number; most: number };
  /** Seconds since the last answer. */
  age?: number | null;
  /** Warnings of the last day that only the full list had. */
  missed?: number;
  /** Seconds from a warning's own time to when it was seen here, over the last day: half of them, and nine of ten, were faster. */
  delay?: { count: number; half: number; most: number };
}

export interface WatcherParts {
  /** Null: watch, note the delays, and send nothing. */
  sender: { send(phone: Phone, text: string, rank: number, until: number, still?: () => boolean, about?: string): Promise<Outcome> } | null;
  registrations: Registrations;
  weather: Weather;
  folder: string;
  now?: () => number;
  /** Whether browsers are sent anything (keys.ts). */
  browsers?: boolean;
}

/** Time for the test that comes when it's switched on. */
const ASK_NEW_MS = 5 * 60_000;
const ASK_NEW_AGAIN_MS = 6 * 3_600_000;
const UNPROVEN_KEPT_MS = 2 * DAY_MS;
/** Behind every warning. */
const LEAST = -1;
/** Corrections go out after all that is news, whatever they correct. */
const rankOf = (w: Waiting) => (w.before ? 0 : w.news.m.a.rank);

/**
 * What a push service may put a later message in place of: the same warning, and without an outline the same zones of it.
 * One message for a zone next door would take away the one that is for the place.
 */
const topicOf = ({ event, m }: News | Change) => [event, ...(m.rings ? [] : [...m.codes].sort())].join(" ");

const say = (what: string, err?: unknown) => console.error(`[push] ${what}${err === undefined ? "" : `: ${err instanceof Error ? err.message : String(err)}`}`);

export class Watcher {
  readonly registrations: Registrations;
  private readonly sender: WatcherParts["sender"];
  private readonly weather: Weather;
  private readonly folder: string;
  private readonly now: () => number;
  private readonly file: JsonFile<Saved>;
  private readonly browsers: boolean;
  private readonly zonesFile: JsonFile<Record<string, Zone>>;
  private saved: Saved = { cursor: 0, told: {}, unsent: [] };
  private zones: Record<string, Zone> = {};
  private waiting: Waiting[] = [];
  private readonly started: number;

  /** Message ids already looked at. */
  private seen = new Set<string>();
  /** Since when there has been no break. */
  private lookingSince = 0;
  private savedAt = 0;
  private answeredAt = 0;
  private fullListAt = 0;
  private fullList: NwsMessage[] | null = null;
  private registrationsAt = 0;
  private failures = 0;
  private readonly missedAt: number[] = [];
  private readonly delays: { at: number; seconds: number }[] = [];
  /** Messages taken and not taken by the hour, of phones whose address has worked before. */
  private handed: { hour: number; good: number; bad: number }[] = [];
  private readonly inHand = new Set<Waiting>();
  /** Zones being asked for. */
  private readonly drawing = new Map<string, Promise<string[]>>();
  /** When those that never took a message were last sent one. */
  private readonly askedNew = new Map<string, number>();
  private stopped = false;

  constructor({ sender, registrations, weather, folder, now = Date.now, browsers = false }: WatcherParts) {
    this.browsers = browsers && !!sender;
    this.sender = sender;
    this.registrations = registrations;
    this.weather = weather;
    this.folder = folder;
    this.now = now;
    this.started = now();
    this.file = new JsonFile(folder, "told.json", () => ({
      ...this.saved,
      unsent: [...new Set(this.waiting.filter((w) => !w.before).map((w) => w.news.event))],
      ...(this.browsers && { before: Object.fromEntries(this.waiting.flatMap((w) => (w.before ? [[w.news.event, w.before]] : [])).reverse()) }),
    }));
    this.zonesFile = new JsonFile(folder, "zones.json", () => this.zones);
  }

  /** What is known from before, and whom to wake. */
  async load() {
    this.saved = { ...this.saved, ...(await this.file.read()) };
    // Decided anew by the first look: they may have been cancelled or got worse meanwhile.
    this.saved.on = { ...this.saved.on, ...this.saved.before };
    for (const event of this.saved.unsent) {
      delete this.saved.told[event];
      delete this.saved.on[event];
    }
    this.zones = (await this.zonesFile.read()) ?? {};
    if (this.sender) await this.registrations.load();
  }

  /** One look at what's new. Returns how long to wait before the next, in ms. */
  async look(): Promise<number> {
    const at = this.now();
    /** The list of messages doesn't come, but the full one does. */
    let onFullList = false;
    this.renewRegistrations(at);
    this.askQuiet(at);
    this.askNew(at);
    try {
      // What is out when this starts for the first time is no news: the phones' own checks have told about it.
      if (!this.saved.cursor) {
        const messages = this.read(await this.weather.active());
        const news = inForce(messages).flatMap((m) => noteNews(this.saved.told, m, at) ?? []);
        if (this.browsers) noteChanges((this.saved.on ??= {}), messages, news, this.saved.told, at);
        this.saved.cursor = this.fullListAt = at;
      }
      // Asked for before the messages below are, so one that is only in there isn't just newer.
      const { fullList } = this;
      this.fullList = null;
      this.askFullList(at);

      let recent: NwsMessage[];
      try {
        recent = await this.weather.since(this.saved.cursor - LOOK_BACK_MS);
      } catch (err) {
        if (err instanceof HttpError && err.status === 429) throw err;
        // The other list may still work. The messages of the time until then are asked for once this one does again.
        await this.tell(this.newsIn(await this.weather.active()), false);
        this.answeredAt = this.now();
        onFullList = true;
        throw err;
      }
      const gap = at - this.saved.cursor > LATE_MS;
      if (gap || !this.lookingSince) this.lookingSince = at;
      const news = recent.some((f) => !this.seen.has(f.properties.id)) ? this.newsIn(recent, this.seen) : [];
      this.seen = new Set(recent.map((f) => f.properties.id));
      this.saved.cursor = at;
      this.answeredAt = this.now();
      this.failures = 0;
      await this.tell(news, gap);

      if (fullList) {
        const only = fullList.filter((f) => !this.seen.has(f.properties.id));
        const missed = this.newsIn([...recent, ...only]);
        // After a break the full list is where the rest comes from. What came out while this was looking should have been seen.
        const late = missed.filter((n) => Date.parse(n.m.a.sent) > this.lookingSince);
        this.missedAt.push(...late.map(() => at));
        if (late.length) say(`only the full list had ${late.map((n) => `${n.event} (${n.m.a.event}, sent ${n.m.a.sent})`).join(", ")}`);
        await this.tell(missed, gap || late.length < missed.length, late.length > 0);
      }
      // No longer than that either, when the clock was put back meanwhile.
      return Math.min(POLL_MS, Math.max(0, POLL_MS - (this.now() - at)));
    } catch (err) {
      if (!this.failures++) say("the National Weather Service can't be read", err);
      if (onFullList) return POLL_MS * 2;
      const asked = err instanceof HttpError ? (err.retryAfterSec ?? 0) * 1000 : 0;
      return Math.max(Math.min(POLL_MS * 2 ** (this.failures - 1), 30_000), Math.min(asked, 5 * 60_000));
    }
  }

  private askFullList(at: number) {
    if (at - this.fullListAt < FULL_LIST_MS) return;
    this.fullListAt = at;
    this.weather.active().then(
      (list) => (this.fullList = list),
      (err) => {
        say("the full list didn't come", err);
        this.fullListAt = at - FULL_LIST_MS + LATE_MS;
      },
    );
  }

  private read(messages: NwsMessage[]): Message[] {
    return messages.flatMap((f) => {
      try {
        return [readMessage(f, this.now())];
      } catch (err) {
        // One that makes no sense doesn't keep the others back.
        say(`can't read ${f?.properties?.id}`, err);
        return [];
      }
    });
  }

  /** What of these is news, but for those `seen`. It waits to be handed over from here on. */
  private newsIn(list: NwsMessage[], seen?: ReadonlySet<string>): News[] {
    const messages = this.read(list);
    const found = inForce(messages).flatMap((m) => {
      if (seen?.has(m.a.id)) return [];
      try {
        const news = noteNews(this.saved.told, m, this.now(), this.browsers);
        if (!news) return [];
        const { codes = [] } = news;
        const squares = [...(news.squares ?? []), ...(news.small ?? [])];
        const waiting: Waiting = { news, text: packNews(news, this.now()), kind: kindBit(m.a.event), warning: isWarning(m.a), squares, codes, again: 0 };
        // A lesser one that is still on its way there needn't come anymore.
        for (const w of this.waiting) if (w.news.event === news.event) this.leave(w, squares, codes);
        if (this.sender) this.waiting.push(waiting);
        return [news];
      } catch (err) {
        say(`can't use ${m.a.id}`, err);
        return [];
      }
    });
    // Only after that: what an outline has gained is news, whatever becomes of an earlier message about it.
    this.overtake(messages);
    if (this.browsers) this.change(messages, found);
    return found;
  }

  /** What browsers are told besides the news: that a warning they were told about ends at another time. */
  private change(messages: Message[], news: News[]) {
    const on = (this.saved.on ??= {});
    const was = { ...on };
    for (const c of noteChanges(on, messages, news, this.saved.told, this.now())) {
      // An earlier correction that is still on its way there needn't come anymore.
      for (const w of this.waiting) if (w.before && w.news.event === c.event) this.leave(w, c.small, c.codes);
      const text = packNews(c, this.now(), true);
      this.waiting.push({ news: c, before: was[c.event]!, text, kind: kindBit(c.m.a.event), warning: isWarning(c.m.a), squares: c.small, codes: c.codes, again: 0 });
    }
  }

  /** What later messages say about warnings that aren't handed over everywhere: they don't go where they're over. */
  private overtake(messages: Message[]) {
    for (const w of this.waiting) {
      const { event, m } = w.news;
      if (w.before) continue;
      const later = messages.filter((l) => Date.parse(l.a.sent) > Date.parse(m.a.sent) && (eventOf(l.a, (name) => this.saved.told[name]?.ends) === event || l.a.references?.includes(m.a.id)));
      const on = inForce(later);
      if (!later.length || (m.rings && on.some((l) => !l.rings))) continue;
      if (m.rings) {
        const area = new Set(on.flatMap((l) => [...grownIn(l.rings!, []), ...(this.browsers ? smallSquaresOf(l.rings!) : [])]));
        const gone = w.squares.filter((s) => !area.has(s));
        this.leave(w, gone, []);
        if (gone.length) this.untold(event, m, on.map((l) => ({ level: w.news.level, rings: l.rings! })));
      } else {
        const going = new Set(on.flatMap((l) => l.codes));
        const over = new Set(later.flatMap((l) => l.codes).filter((code) => !going.has(code)));
        if (!m.codes.some((code) => over.has(code))) continue;
        this.leave(w, [], [...over]);
        this.untold(event, m, [], over);
        w.news = { ...w.news, m: { ...m, codes: m.codes.filter((code) => !over.has(code)) } };
        w.text = packNews(w.news, this.now());
      }
    }
  }

  /**
   * It wasn't told there after all, only `instead`. The message that goes on with the rest can come after the one that
   * cancels a part: then it's news again, for those who never heard. The others show nothing twice.
   */
  private untold(event: string, m: Message, instead: ToldAreas[string]["parts"], codes?: ReadonlySet<string>) {
    const told = this.saved.told[event];
    if (!told) return;
    const parts = m.rings ? [...told.parts.filter((p) => p.rings !== m.rings), ...instead] : told.parts.map((p) => (p.codes ? { ...p, codes: p.codes.filter((c) => !codes?.has(c)) } : p));
    told.parts = parts.filter((p) => p.rings || p.codes?.length);
  }

  /** It needn't go to these squares and zones. */
  private leave(w: Waiting, squares: string[], codes: string[]) {
    const not = new Set([...squares, ...codes]);
    if (!not.size) return;
    w.squares = w.squares.filter((s) => !not.has(s));
    w.codes = w.codes.filter((code) => !not.has(code));
    if (w.area) w.area = this.areaOf(w);
  }

  /** The squares it goes to, as far as its zones have been drawn. */
  private areaOf = (w: Waiting) => {
    const zones = w.codes.flatMap((code) => this.zones[code] ?? []);
    return new Set([...w.squares, ...(w.before ? [] : zones.flatMap((z) => z.squares)), ...(this.browsers ? w.codes.flatMap((code) => (this.zones[code] && (this.zones[code].parts || w.whole?.has(code)) ? smallIn(this.zones[code]) : [])) : [])]);
  };

  /** `gap`: nobody was looking when they came, so they say nothing about how fast that is. */
  private async tell(news: News[], gap: boolean, missed = false) {
    const at = this.now();
    if (news.length || at - this.savedAt >= LATE_MS) {
      forgetEnded(this.saved.told, at);
      this.savedAt = at;
      await this.save();
    }
    this.handOver();
    if (!news.length) return;
    const lines = news.map(({ m, event, why, level }) => ({
      event,
      kind: m.a.event,
      why,
      level,
      sent: m.a.sent,
      seen: new Date(at).toISOString(),
      seconds: Math.round((at - Date.parse(m.a.sent)) / 1000),
      ...(gap && { gap }),
      ...(missed && { missed }),
    }));
    if (!gap) this.delays.push(...lines.map(({ seconds }) => ({ at, seconds })));
    await this.note(lines);
  }

  /** Written before anything is sent. When the disk won't have it, it is sent all the same. */
  private async save() {
    try {
      await this.file.write();
    } catch (err) {
      say("can't save what was told", err);
    }
  }

  private async note(lines: object[]) {
    try {
      const file = path.join(this.folder, "delays.jsonl");
      await mkdir(this.folder, { recursive: true, mode: 0o700 });
      await appendFile(file, lines.map((l) => `${JSON.stringify(l)}\n`).join(""), { mode: 0o600 });
      if ((await stat(file)).size > MAX_NOTES) await rename(file, `${file}.old`);
    } catch (err) {
      say("can't note the delays", err);
    }
  }

  /** Starts on everything that waits, the most dangerous first. */
  private handOver() {
    const { sender } = this;
    if (!sender || !this.registrations.known) return;
    for (const w of this.waiting.filter((w) => !this.inHand.has(w) && w.again <= this.now()).sort((a, b) => rankOf(b) - rankOf(a))) {
      this.inHand.add(w);
      void this.handOverOne(w, sender)
        .catch((err) => say(`${w.news.event} wasn't sent`, err))
        .finally(() => this.inHand.delete(w));
    }
  }

  private async handOverOne(w: Waiting, sender: NonNullable<WatcherParts["sender"]>) {
    const { ends } = w.news;
    const sent = new Set<string>();
    // Before every try: whether the phone is still registered, and the warning still goes on around it.
    const still = (id: string) => () => !!this.registrations.get(id)?.squares.some((s) => w.area!.has(s));
    /** To everybody in its squares, as far as they're known by now. */
    const toAll = async () => {
      const area = (w.area = this.areaOf(w));
      const phones = [...this.registrations.in(area)].filter((r) => !sent.has(r.id) && r.kinds & w.kind && (w.warning || r.level > 1) && (this.browsers || !inBrowser(r)));
      for (const phone of phones) sent.add(phone.id);
      await Promise.all(
        phones.map(async (phone) => {
          const browser = inBrowser(phone);
          this.count(phone, await sender.send(phone, browser ? this.textFor(w, phone) : w.text, rankOf(w), ends, still(phone.id), browser ? topicOf(w.news) : undefined));
        }),
      );
    };
    const unknown: string[] = [];
    // Who is in a zone that is known isn't kept waiting by one that has to be asked for and doesn't come.
    const missing = this.registrations.size ? w.codes.filter((code) => !this.drawn(code)) : [];
    if (this.registrations.size) for (const code of w.codes) if (!missing.includes(code)) void this.squaresIn(code).catch(() => {});
    await Promise.all([
      toAll(),
      ...missing.map(async (code) => {
        try {
          await this.squaresIn(code);
          (w.whole ??= new Set()).add(code);
        } catch {
          return void unknown.push(code);
        }
        await toAll();
      }),
    ]);
    // Zones that couldn't be drawn are tried again, for as long as the warning lasts and goes on there.
    const codes = unknown.filter((code) => w.codes.includes(code));
    if (codes.length && ends > this.now()) return void Object.assign(w, { squares: [], codes, again: this.now() + ZONE_AGAIN_MS });
    this.waiting = this.waiting.filter((other) => other !== w);
    await this.save();
  }

  /** A browser has to show something for it, so it isn't sent to look for itself: an area that is too long is cut to where it is. */
  private textFor(w: Waiting, phone: Registration): string {
    if (!w.text.endsWith(',"p":1}')) return w.text;
    const here = new Set(phone.squares.map(bigOf));
    return cutNews(w.news, this.now(), [...here], (code) => !!this.zones[code]?.squares.some((s) => here.has(s)), w.news.why === "changed");
  }

  private count(phone: Registration, outcome: Outcome) {
    const { proven } = this.registrations;
    this.learn(phone, outcome);
    // The first that ever works: what came before only said that others don't.
    if (outcome === "taken" && !proven) this.handed = [];
    // Anybody can register an address that never works. Once one has, only those that have count.
    if (outcome === "gone" || outcome === "dropped" || (outcome !== "taken" && proven && !phone.works)) return;
    const hour = Math.floor(this.now() / 3_600_000);
    let handed = this.handed.at(-1);
    if (handed?.hour !== hour) this.handed.push((handed = { hour, good: 0, bad: 0 }));
    if (this.handed.length > 2) this.handed.shift();
    if (outcome === "taken") handed.good++;
    else handed.bad++;
  }

  /** What came of a message says something about the phone's address. */
  private learn(phone: Registration, outcome: Outcome) {
    if (outcome === "taken") this.registrations.took(phone, this.now());
    if (outcome === "refused") this.registrations.refused(phone);
    if (outcome === "gone") this.registrations.forget(phone);
  }

  /** Whether a zone's squares are known, however old they are: an outline from before is good enough to go by. */
  private drawn = (code: string) => !!this.zones[code] && (!!this.zones[code].parts || !this.browsers);

  /** The squares of a zone: asked for once a month, and the ones known are good enough when there's no answer. */
  private squaresIn(code: string): Promise<string[]> {
    const day = Math.floor(this.now() / DAY_MS);
    const known = this.zones[code];
    // One from before there were small squares is asked for again when they're needed.
    if (known && day - known.day < ZONE_DAYS && (known.parts || !this.browsers)) return Promise.resolve(known.squares);
    const asked = this.drawing.get(code);
    if (asked) return asked;
    // Each waits for the one that many places before it.
    const turn = [...this.drawing.values()].at(-ZONES_AT_ONCE);
    const mine = (async () => {
      await turn?.catch(() => {});
      try {
        const zone = keptAs(day, await this.weather.squaresIn(code));
        this.zones[code] = zone;
        this.zonesFile.write().catch((err) => say("can't save the zones", err));
        return zone.squares;
      } catch (err) {
        if (known) return known.squares;
        throw err;
      } finally {
        this.drawing.delete(code);
      }
    })();
    this.drawing.set(code, mine);
    return mine;
  }

  private renewRegistrations(at: number) {
    if (at - this.registrationsAt < REGISTRATIONS_MS) return;
    this.registrationsAt = at;
    // Without the reason: a query's error repeats what was asked.
    this.registrations.refresh(at).catch(() => {
      say("the registrations can't be read from the database");
      this.registrationsAt = at - REGISTRATIONS_MS + LATE_MS;
    });
  }

  /** Once a day: a word to browsers that haven't been heard from for weeks. Showing it, they register again. */
  private askQuiet(at: number) {
    const { sender } = this;
    const day = dayOf(at);
    if (!sender || !this.browsers || !this.registrations.known || this.saved.asked === day || new Date(at).getUTCHours() < ASK_FROM_HOUR) return;
    this.saved.asked = day;
    const text = JSON.stringify({ v: 1, t: "check", at });
    for (const phone of this.registrations.all()) {
      if (!inBrowser(phone) || !QUIET_DAYS.includes(day - phone.seenDay)) continue;
      // One that registers meanwhile needn't be asked.
      const still = () => this.registrations.get(phone.id)?.seenDay === phone.seenDay;
      void sender.send(phone, text, LEAST, at + DAY_MS / 2, still, "check").then((outcome) => this.learn(phone, outcome));
    }
  }

  /**
   * Who has never taken a message is sent one word: made-up entries would fill the room for everybody else
   * (PUSH_MAX_PHONES). It's gone when the push service doesn't know the address, refuses it three times, or takes nothing
   * for it in two days; a real one that was away so long registers again. To the Android app the word means that it
   * should look for warnings by itself, which it does quietly. Once taken it's never sent again, so it costs no battery.
   */
  private askNew(at: number) {
    const { sender } = this;
    if (!sender || !this.registrations.known) return;
    for (const phone of this.registrations.unproven()) {
      const browser = inBrowser(phone);
      if (browser && !this.browsers) continue;
      const age = at - phone.since!;
      // Not when nobody's are taken: then it's our keys, or our connection.
      if (age > UNPROVEN_KEPT_MS && this.registrations.tookAt > phone.since!) {
        this.registrations.forget(phone);
        continue;
      }
      const last = this.askedNew.get(phone.id) ?? -Infinity;
      if (age < ASK_NEW_MS || at - last < ASK_NEW_AGAIN_MS) continue;
      this.askedNew.set(phone.id, at);
      void sender.send(phone, JSON.stringify({ v: 1, t: "check", at }), LEAST, at + ASK_NEW_AGAIN_MS, () => !!this.registrations.get(phone.id)?.since, browser ? "check" : undefined).then((outcome) => {
        this.learn(phone, outcome);
        if (outcome === "taken" || outcome === "gone") this.askedNew.delete(phone.id);
      });
    }
  }

  /** For the test button: a message that can't be taken for a warning, to this phone alone. `outcome`: null while nothing is known. */
  async test(id: string, delayMs: number): Promise<{ sentAt: number; outcome: Outcome | null }> {
    const sentAt = this.now() + delayMs;
    const send = async (): Promise<Outcome> => {
      const phone = this.registrations.get(id);
      if (!phone) return "dropped";
      const outcome = await this.sender!.send(phone, JSON.stringify({ v: 1, t: "test", at: sentAt }), 0, sentAt + TEST_KEPT_MS, () => !!this.registrations.get(id));
      this.learn(phone, outcome);
      return outcome;
    };
    if (!delayMs) return { sentAt, outcome: await Promise.race([send(), new Promise<null>((r) => setTimeout(r, TEST_ANSWER_MS, null).unref())]) };
    setTimeout(() => void send(), delayMs);
    return { sentAt, outcome: null };
  }

  state(): PushState {
    const now = this.now();
    const recent = (at: number) => now - at < DAY_MS;
    while (this.missedAt.length && !recent(this.missedAt[0]!)) this.missedAt.shift();
    while (this.delays.length && !recent(this.delays[0]!.at)) this.delays.shift();
    const seconds = this.delays.map((d) => d.seconds).sort((a, b) => a - b);
    const good = this.handed.reduce((n, h) => n + h.good, 0);
    const bad = this.handed.reduce((n, h) => n + h.bad, 0);
    return {
      state: now - (this.answeredAt || this.started) > LATE_MS ? "late" : !this.sender ? "recording" : bad > good ? "failing" : "on",
      ...(this.sender && { phones: { now: this.registrations.size, most: this.registrations.most } }),
      age: this.answeredAt ? Math.round((now - this.answeredAt) / 1000) : null,
      missed: this.missedAt.length,
      ...(seconds.length && { delay: { count: seconds.length, half: seconds[seconds.length >> 1]!, most: seconds[Math.floor(seconds.length * 0.9)]! } }),
    };
  }

  /** Looks again and again. */
  async run() {
    await this.load();
    if (!this.sender) void this.compareWithOthers();
    while (!this.stopped) {
      const wait = await this.look();
      await new Promise((r) => setTimeout(r, wait));
    }
  }

  stop() {
    this.stopped = true;
  }

  /** While only the delays are noted: when Iowa State's list has a storm warning, to see whether it is worth asking too. */
  private async compareWithOthers() {
    let known: Set<string> | null = null;
    while (!this.stopped) {
      try {
        const events = await this.weather.others();
        const at = new Date(this.now()).toISOString();
        const fresh = known ? events.filter((e) => !known!.has(e)) : [];
        known = new Set([...(known ?? []), ...events]);
        if (fresh.length) await this.note(fresh.map((event) => ({ event, iowa: at })));
      } catch {
        /* Only a comparison. */
      }
      await new Promise((r) => setTimeout(r, OTHERS_MS));
    }
  }
}

/** One for the whole server: Next.js gives the start (instrumentation.ts) and every route a copy of this file each. */
const held = globalThis as typeof globalThis & { __stormcentralPush?: Watcher };

/** The watcher, if it runs here. */
export const pushWatcher = () => held.__stormcentralPush ?? null;

/** The watcher, if it wakes phones. */
export const sendingWatcher = () => (pushMode() === "send" ? pushWatcher() : null);

export const pushState = (): PushState => pushWatcher()?.state() ?? { state: "off" };

/** Called once, when the server starts (instrumentation.ts). Without keys (keys.ts) nothing starts. */
export function startPush() {
  const mode = pushMode();
  if (mode !== "send" && ownServer()) void keepNobody();
  if (mode === "off" || held.__stormcentralPush) return;
  const folder = pushFolder();
  held.__stormcentralPush = new Watcher({
    sender: mode === "send" ? new PushSender(pushKeys()!, trueNow) : null,
    registrations: new Registrations(folder),
    weather: weather(pushTest().weather),
    folder,
    now: trueNow,
    browsers: pushWeb(),
  });
  void held.__stormcentralPush.run().catch((err) => say("stopped", err));
  console.log(`[push] watching for warnings (${mode})`);
}

/**
 * A server that wakes no phones keeps no list of them, and the database keeps nobody longer than it says: phones that
 * registered while it did can't renew that, so sixty days after the last one it's empty.
 */
async function keepNobody() {
  await removeFile(pushFolder()).catch((err) => say("can't delete the list of phones", err));
  // Also without keys: they may have been taken away.
  const daily = () => removeOld(Date.now()).catch(() => say("old registrations can't be deleted"));
  void daily();
  setInterval(() => void daily(), DAY_MS).unref();
}
