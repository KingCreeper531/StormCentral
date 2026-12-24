/**
 * Watches the National Weather Service for new warnings and wakes the phones near them, a minute or two after one is
 * issued. The phones decide by themselves whether it is for one of their places, and go on checking by themselves too:
 * whatever goes wrong here, a warning comes later, not never.
 *
 * Every 5 seconds it asks for the messages of the last 15 minutes (news.ts says which are news), and every 10 minutes
 * for the full list, to find what that missed. What it told about is on the disk before anything is sent, with what
 * hasn't been handed over yet: after a restart in between, that is decided anew. A phone that gets the same warning
 * twice shows it once.
 */
import { appendFile, mkdir, rename, stat } from "node:fs/promises";
import path from "node:path";
import { HttpError } from "../../api/http";
import { JsonFile } from "./files";
import { pushFolder, pushKeys, pushMode, pushTest } from "./keys";
import { forgetEnded, inForce, isWarning, kindBit, noteNews, packNews, readMessage, type Message, type News, type NwsMessage, type ToldAreas } from "./news";
import { Registrations, type Registration } from "./registrations";
import { PushSender, type Outcome, type Phone } from "./send";
import { weather, type Weather } from "./weather";

const POLL_MS = 5_000;
/** Messages can reach the list minutes after the time they carry. */
const LOOK_BACK_MS = 15 * 60_000;
const FULL_LIST_MS = 10 * 60_000;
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
}

/** To be handed over to the push services, as soon as it is known whom to. */
interface Waiting {
  event: string;
  text: string;
  rank: number;
  until: number;
  /** The kind of warning, as in a registration. */
  kind: number;
  warning: boolean;
  squares: string[];
  codes: string[];
  /** Not tried before this: some of its zones couldn't be drawn. */
  again: number;
}

export interface PushState {
  /** late: no answer from the NWS for a minute. failing: push services refuse more than they take. */
  state: "off" | "recording" | "on" | "late" | "failing";
  /** Seconds since the last answer. */
  age?: number | null;
  /** Warnings of the last day that only the full list had. */
  missed?: number;
  /** Seconds from a warning's own time to when it was seen here, over the last day: half of them, and nine of ten, were faster. */
  delay?: { count: number; half: number; most: number };
}

export interface WatcherParts {
  /** Null: watch, note the delays, and send nothing. */
  sender: { send(phone: Phone, text: string, rank: number, until: number): Promise<Outcome> } | null;
  registrations: Registrations;
  weather: Weather;
  folder: string;
  now?: () => number;
}

const say = (what: string, err?: unknown) => console.error(`[push] ${what}${err === undefined ? "" : `: ${err instanceof Error ? err.message : String(err)}`}`);

export class Watcher {
  readonly registrations: Registrations;
  private readonly sender: WatcherParts["sender"];
  private readonly weather: Weather;
  private readonly folder: string;
  private readonly now: () => number;
  private readonly file: JsonFile<Saved>;
  private readonly zonesFile: JsonFile<Record<string, { day: number; squares: string[] }>>;
  private saved: Saved = { cursor: 0, told: {}, unsent: [] };
  private zones: Record<string, { day: number; squares: string[] }> = {};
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
  /** Messages taken and not taken, by the hour. */
  private readonly handed: { hour: number; good: number; bad: number }[] = [];
  private readonly inHand = new Set<Waiting>();
  /** Zones being asked for. */
  private readonly drawing = new Map<string, Promise<string[]>>();
  private stopped = false;

  constructor({ sender, registrations, weather, folder, now = Date.now }: WatcherParts) {
    this.sender = sender;
    this.registrations = registrations;
    this.weather = weather;
    this.folder = folder;
    this.now = now;
    this.started = now();
    this.file = new JsonFile(folder, "told.json", () => ({ ...this.saved, unsent: [...new Set(this.waiting.map((w) => w.event))] }));
    this.zonesFile = new JsonFile(folder, "zones.json", () => this.zones);
  }

  /** What is known from before, and whom to wake. */
  async load() {
    this.saved = { ...this.saved, ...(await this.file.read()) };
    // Decided anew by the first look: they may have been cancelled or got worse meanwhile.
    for (const event of this.saved.unsent) delete this.saved.told[event];
    this.zones = (await this.zonesFile.read()) ?? {};
    if (this.sender) await this.registrations.load();
  }

  /** One look at what's new. Returns how long to wait before the next, in ms. */
  async look(): Promise<number> {
    const at = this.now();
    /** The list of messages doesn't come, but the full one does. */
    let onFullList = false;
    this.renewRegistrations(at);
    try {
      // What is out when this starts for the first time is no news: the phones' own checks have told about it.
      if (!this.saved.cursor) {
        for (const m of this.read(await this.weather.active())) noteNews(this.saved.told, m, at);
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
        await this.tell(this.newsIn(this.read(await this.weather.active())), false);
        this.answeredAt = this.now();
        onFullList = true;
        throw err;
      }
      const gap = at - this.saved.cursor > LATE_MS;
      if (gap || !this.lookingSince) this.lookingSince = at;
      const unseen = recent.some((f) => !this.seen.has(f.properties.id)) ? this.read(recent).filter((m) => !this.seen.has(m.a.id)) : [];
      const news = this.newsIn(unseen);
      this.seen = new Set(recent.map((f) => f.properties.id));
      this.saved.cursor = at;
      this.answeredAt = this.now();
      this.failures = 0;
      await this.tell(news, gap);

      if (fullList) {
        const only = fullList.filter((f) => !this.seen.has(f.properties.id));
        const missed = this.newsIn(this.read([...recent, ...only]));
        // After a break the full list is where the rest comes from. What came out while this was looking should have been seen.
        const late = missed.filter((n) => Date.parse(n.m.a.sent) > this.lookingSince);
        this.missedAt.push(...late.map(() => at));
        if (late.length) say(`only the full list had ${late.map((n) => `${n.event} (${n.m.a.event}, sent ${n.m.a.sent})`).join(", ")}`);
        await this.tell(missed, gap || late.length < missed.length, late.length > 0);
      }
      return Math.max(0, POLL_MS - (this.now() - at));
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
    return inForce(
      messages.flatMap((f) => {
        try {
          return [readMessage(f, this.now())];
        } catch (err) {
          // One that makes no sense doesn't keep the others back.
          say(`can't read ${f?.properties?.id}`, err);
          return [];
        }
      }),
    );
  }

  /** What of this is news. It waits to be handed over from here on. */
  private newsIn(messages: Message[]): News[] {
    return messages.flatMap((m) => {
      try {
        const news = noteNews(this.saved.told, m, this.now());
        if (!news) return [];
        const { event, ends: until, squares = [], codes = [] } = news;
        const waiting = { event, text: packNews(news, this.now()), rank: m.a.rank, until, kind: kindBit(m.a.event), warning: isWarning(m.a), squares, codes, again: 0 };
        if (this.sender) this.waiting.push(waiting);
        return [news];
      } catch (err) {
        say(`can't use ${m.a.id}`, err);
        return [];
      }
    });
  }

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
    for (const w of this.waiting.filter((w) => !this.inHand.has(w) && w.again <= this.now()).sort((a, b) => b.rank - a.rank)) {
      this.inHand.add(w);
      void this.handOverOne(w, sender)
        .catch((err) => say(`${w.event} wasn't sent`, err))
        .finally(() => this.inHand.delete(w));
    }
  }

  private async handOverOne(w: Waiting, sender: NonNullable<WatcherParts["sender"]>) {
    const squares = new Set(w.squares);
    const unknown: string[] = [];
    if (this.registrations.size) {
      await Promise.all(
        w.codes.map(async (code) => {
          try {
            for (const square of await this.squaresIn(code)) squares.add(square);
          } catch {
            unknown.push(code);
          }
        }),
      );
    }
    const phones = [...this.registrations.in(squares)].filter((r) => r.kinds & w.kind && (w.warning || r.level > 1));
    await Promise.all(phones.map(async (phone) => this.count(phone, await sender.send(phone, w.text, w.rank, w.until))));
    // Zones that couldn't be drawn are tried again, for as long as the warning lasts.
    if (unknown.length && w.until > this.now()) return void Object.assign(w, { squares: [], codes: unknown, again: this.now() + ZONE_AGAIN_MS });
    this.waiting = this.waiting.filter((other) => other !== w);
    await this.save();
  }

  private count(phone: Registration, outcome: Outcome) {
    if (outcome === "gone") return void this.registrations.remove(phone.id).catch(() => {});
    const hour = Math.floor(this.now() / 3_600_000);
    let handed = this.handed.at(-1);
    if (handed?.hour !== hour) this.handed.push((handed = { hour, good: 0, bad: 0 }));
    if (this.handed.length > 2) this.handed.shift();
    if (outcome === "taken") handed.good++;
    else handed.bad++;
  }

  /** The squares of a zone: asked for once a month, and the ones known are good enough when there's no answer. */
  private squaresIn(code: string): Promise<string[]> {
    const day = Math.floor(this.now() / DAY_MS);
    const known = this.zones[code];
    if (known && day - known.day < ZONE_DAYS) return Promise.resolve(known.squares);
    const asked = this.drawing.get(code);
    if (asked) return asked;
    // Each waits for the one that many places before it.
    const turn = [...this.drawing.values()].at(-ZONES_AT_ONCE);
    const mine = (async () => {
      await turn?.catch(() => {});
      try {
        const squares = await this.weather.squaresIn(code);
        this.zones[code] = { day, squares };
        this.zonesFile.write().catch((err) => say("can't save the zones", err));
        return squares;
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
    if (at - this.registrationsAt < FULL_LIST_MS) return;
    this.registrationsAt = at;
    // Without the reason: a query's error repeats what was asked.
    this.registrations.refresh(at).catch(() => {
      say("the registrations can't be read from the database");
      this.registrationsAt = at - FULL_LIST_MS + LATE_MS;
    });
  }

  /** For the test button: a message that can't be taken for a warning, to this phone alone. `outcome`: null while nothing is known. */
  async test(phone: Registration, delayMs: number): Promise<{ sentAt: number; outcome: Outcome | null }> {
    const sentAt = this.now() + delayMs;
    const send = () => this.sender!.send(phone, JSON.stringify({ v: 1, t: "test", at: sentAt }), 0, sentAt + TEST_KEPT_MS);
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
  if (mode === "off" || held.__stormcentralPush) return;
  const folder = pushFolder();
  held.__stormcentralPush = new Watcher({
    sender: mode === "send" ? new PushSender(pushKeys()!) : null,
    registrations: new Registrations(folder),
    weather: weather(pushTest().weather),
    folder,
  });
  void held.__stormcentralPush.run().catch((err) => say("stopped", err));
  console.log(`[push] watching for warnings (${mode})`);
}
