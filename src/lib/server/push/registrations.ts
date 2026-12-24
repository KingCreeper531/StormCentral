/**
 * The phones to wake (table `push_registrations`): an address at the push service, the keys to write to that phone
 * alone, and the map squares its places are in. Nothing says whose phone it is or where exactly, and nowhere is it
 * noted who was sent what. The nightly backup leaves the table out (scripts/backup-db.ts).
 *
 * The database has the last word, and only this server changes it: the backup copy of the app deletes at most. All of
 * it is also held in memory, for speed, and in a file, for a start without a database. The file is written once a
 * minute at most, since it is written whole; only a phone that signs off doesn't wait for that.
 */
import { rm } from "node:fs/promises";
import path from "node:path";
import { and, asc, eq, gt, inArray, lt, ne } from "drizzle-orm";
import { getDb } from "../../db/client";
import { pushRegistrations } from "../../db/schema";
import { memoryRateLimit } from "../rate-limit";
import { JsonFile, removeUnfinished } from "./files";
import { pushMost } from "./keys";
import { isSmall } from "./squares";
import type { Phone } from "./send";

export interface Registration extends Phone {
  squares: string[];
  /** The kinds it wants, a bit each (news.ts). */
  kinds: number;
  /** 1: warnings. 2: watches, advisories and statements too. */
  level: number;
  /** When the app last registered, in days since 1970. It does every week. */
  seenDay: number;
  /** Its address has taken a message before. Only the file has this. */
  works?: true;
  /** One that hasn't taken a message yet, and since when it's here (ms). Only the file has this. */
  since?: number;
  /** How often in a row its address has refused one while others took theirs. Only the file has this. */
  refused?: number;
}

/** A browser's registration, not the Android app's: those have small squares (squares.ts). */
export const inBrowser = (r: Pick<Registration, "squares">) => isSmall(r.squares[0] ?? "");

const FILE = "registrations.json";
const KEEP_DAYS = 60;
const SLOW_MS = 10_000;
/** What isn't urgent waits so long, for more of its kind. */
const SOON_MS = 60_000;
/** Rows asked for at once: one answer with all of them would hold everything up. */
const PAGE = 2_000;
/** After that many refusals an address was never ours to write to: made for another server's keys, or made up. */
const REFUSALS = 3;
/** Phones that weren't here before, per minute. The others try again later. */
const NEW_A_MINUTE = 60;
export const dayOf = (now: number) => Math.floor(now / 86_400_000);

/** The database's answer, unless it takes too long. */
async function answered<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("The database doesn't answer")), SLOW_MS)));
  try {
    return await Promise.race([work, slow]);
  } finally {
    clearTimeout(timer);
  }
}

export async function removeFromDatabase(...ids: string[]) {
  if (!ids.length) return;
  const db = await answered(getDb());
  const some = (from: number) => db.delete(pushRegistrations).where(inArray(pushRegistrations.id, ids.slice(from, from + 500)));
  const rest = [];
  for (let from = 500; from < ids.length; from += 500) rest.push(some(from));
  await answered(db.batch([some(0), ...rest]));
}

/** Phones nobody has heard from in sixty days, where no watcher looks after them. */
export async function removeOld(now: number) {
  const db = await answered(getDb());
  await answered(db.delete(pushRegistrations).where(lt(pushRegistrations.seenDay, dayOf(now) - KEEP_DAYS)));
}

/** The file of a server that sends no more. The database still has all that's in it. */
export const removeFile = (folder: string) => Promise.all([rm(path.join(folder, FILE), { force: true }), removeUnfinished(folder, FILE)]);

interface Job {
  /** The phone that registers in it. */
  id?: string;
  run: () => Promise<void>;
  reject: (err: Error) => void;
}

export class Registrations {
  /** Whether there has been anything to read them from yet. */
  known = false;
  private byId = new Map<string, Registration>();
  private bySquare = new Map<string, Set<Registration>>();
  private byEndpoint = new Map<string, Registration>();
  private readonly file: JsonFile<Registration[]>;
  /** Changes to the database, one after another. */
  private readonly queue: Job[] = [];
  private busy = false;
  /** Gone from here, but maybe not from the database yet. */
  private readonly leaving = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Messages taken since the start, and how many that were when an address last refused one. */
  private taken = 0;
  private readonly takenAt = new Map<string, number>();
  private working = 0;
  /** When a push service last took a message of ours, for anybody; 0 since the start of the server if none was. */
  tookAt = 0;

  constructor(
    folder: string,
    /** How many phones there is room for. */
    readonly most = pushMost(),
    private readonly newAMinute = NEW_A_MINUTE,
  ) {
    this.file = new JsonFile(folder, FILE, () => [...this.byId.values()]);
  }

  get size() {
    return this.byId.size;
  }

  /** Whether any phone has ever taken a message: then those that haven't say nothing about our keys. */
  get proven() {
    return this.working > 0;
  }

  get(id: string) {
    return this.byId.get(id);
  }

  /** Those that never took a message. One the file knew nothing of counts as one that has. */
  unproven = () => [...this.byId.values()].filter((r) => r.since && !r.works);

  all = () => [...this.byId.values()];

  /** Those with a place in one of these squares. */
  in(squares: Iterable<string>): Set<Registration> {
    const out = new Set<Registration>();
    for (const square of squares) for (const r of this.bySquare.get(square) ?? []) out.add(r);
    return out;
  }

  /** What the file has, for the start. */
  async load() {
    const all = await this.file.read();
    if (all) this.replace(all);
  }

  /** Takes over what the database has, and drops there whom nobody has heard from in sixty days. */
  refresh(now: number) {
    return this.inTurn(async () => {
      const db = await answered(getDb());
      const all: Registration[] = [];
      for (let last = "", more = true; more; ) {
        const rows = await answered(db.select().from(pushRegistrations).where(gt(pushRegistrations.id, last)).orderBy(asc(pushRegistrations.id)).limit(PAGE));
        for (const row of rows) {
          const { works, refused, since } = this.same(row) ?? {};
          all.push({ ...row, squares: JSON.parse(row.squares) as string[], ...(works && { works }), ...(refused && { refused }), ...(since && { since }) });
        }
        last = rows.at(-1)?.id ?? "";
        more = rows.length === PAGE;
        // The website in between: a database in a file answers without giving it a turn.
        await new Promise((r) => setImmediate(r));
      }
      const old = all.filter((r) => r.seenDay < dayOf(now) - KEEP_DAYS);
      for (const r of old) this.leaving.add(r.id);
      this.replace(all.filter((r) => !this.leaving.has(r.id)));
      this.soon();
    });
  }

  /**
   * A phone registers, or does so again. Rejects without a database, for a phone more than there is room for (keys.ts),
   * and when many new ones come at once: the phone tries again later.
   */
  put(r: Registration) {
    return this.inTurn(async () => {
      const was = this.byId.get(r.id) ?? this.byEndpoint.get(r.endpoint);
      if (!was && (this.size >= this.most || !memoryRateLimit("push-new:all", this.newAMinute, 60_000).ok)) throw new Error("No room");
      this.leaving.delete(r.id);
      const row = { endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth, squares: JSON.stringify(r.squares), kinds: r.kinds, level: r.level, seenDay: r.seenDay };
      const db = await answered(getDb());
      await answered(
        db.batch([
          // The same address with another token: the app lost its own.
          db.delete(pushRegistrations).where(and(eq(pushRegistrations.endpoint, r.endpoint), ne(pushRegistrations.id, r.id))),
          db.insert(pushRegistrations).values({ id: r.id, ...row }).onConflictDoUpdate({ target: pushRegistrations.id, set: row }),
        ]),
      );
      // It signed off meanwhile: that is next.
      if (this.leaving.has(r.id)) throw new Error("Signed off");
      const { works, since = was ? undefined : Date.now() } = (was?.endpoint === r.endpoint && was) || {};
      for (const other of [this.byId.get(r.id), this.byEndpoint.get(r.endpoint)]) if (other) this.drop(other.id);
      this.add({ ...r, ...(works ? { works } : since && { since }) });
      this.soon();
    }, r.id);
  }

  /**
   * A phone signs off: it isn't woken from here on. Done once neither the file nor the database has it, ahead of all
   * that waits its turn. Rejects while the database still has it: the phone asks again, and it is tried here as well.
   */
  async remove(id: string) {
    this.leaving.add(id);
    this.drop(id);
    // What it still wanted to register is out of date.
    for (let i = this.queue.length; i--; ) if (this.queue[i]!.id === id) this.queue.splice(i, 1)[0]!.reject(new Error("Signed off"));
    try {
      await Promise.all([this.file.write(), this.inTurn(() => removeFromDatabase(id), undefined, true)]);
      this.leaving.delete(id);
    } catch (err) {
      this.soon();
      throw err;
    }
  }

  /** The push service has taken a message for this phone. */
  took(phone: Phone, now = Date.now()) {
    this.taken++;
    this.tookAt = now;
    const r = this.same(phone);
    if (!r || (r.works && !r.refused)) return;
    if (!r.works) this.working++;
    r.works = true;
    delete r.since;
    delete r.refused;
    this.soon();
  }

  /** It has refused one. If it's our keys, it refuses everybody's; so this counts only when others took theirs since the last time. */
  refused(phone: Phone) {
    const r = this.same(phone);
    if (!r) return;
    const before = this.takenAt.get(r.id) ?? 0;
    this.takenAt.set(r.id, this.taken);
    if (this.taken <= before) return;
    r.refused = (r.refused ?? 0) + 1;
    if (r.refused >= REFUSALS) this.forget(phone);
    else this.soon();
  }

  /** Its address is of no use: it isn't woken from here on, and gone from the file and the database within a minute or so. */
  forget(phone: Phone) {
    // Not when it has a new one by now.
    if (!this.same(phone)) return;
    this.drop(phone.id);
    this.leaving.add(phone.id);
    this.soon();
  }

  /** Writes down what waited: all of it with one file and one request. */
  async tidy() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    try {
      await this.file.write();
      await this.inTurn(async () => {
        const gone = [...this.leaving];
        await removeFromDatabase(...gone);
        for (const id of gone) this.leaving.delete(id);
      });
    } catch (err) {
      this.soon();
      throw err;
    }
  }

  private soon() {
    this.timer ??= setTimeout(() => void this.tidy().catch(() => {}), SOON_MS).unref();
  }

  /** One change after another: what the database is just being asked for would undo the others. */
  private inTurn(work: () => Promise<unknown>, id?: string, first = false): Promise<void> {
    return new Promise((resolve, reject) => {
      const job: Job = { id, reject, run: () => work().then(() => resolve(), reject) };
      if (first) this.queue.unshift(job);
      else this.queue.push(job);
      void this.workOff();
    });
  }

  private async workOff() {
    if (this.busy) return;
    this.busy = true;
    for (let job; (job = this.queue.shift()); ) await job.run();
    this.busy = false;
  }

  /** The registration this address is from, if the phone still has that one. */
  private same(phone: Pick<Phone, "id" | "endpoint">) {
    const r = this.byId.get(phone.id);
    return r?.endpoint === phone.endpoint ? r : undefined;
  }

  private replace(all: Registration[]) {
    this.byId = new Map();
    this.bySquare = new Map();
    this.byEndpoint = new Map();
    this.working = 0;
    for (const r of all) this.add(r);
    this.known = true;
  }

  private add(r: Registration) {
    this.byId.set(r.id, r);
    this.byEndpoint.set(r.endpoint, r);
    if (r.works) this.working++;
    for (const square of r.squares) this.bySquare.set(square, (this.bySquare.get(square) ?? new Set()).add(r));
  }

  private drop(id: string) {
    const r = this.byId.get(id);
    if (!r) return;
    this.byId.delete(id);
    this.byEndpoint.delete(r.endpoint);
    this.takenAt.delete(id);
    if (r.works) this.working--;
    for (const square of r.squares) {
      const there = this.bySquare.get(square);
      there?.delete(r);
      if (!there?.size) this.bySquare.delete(square);
    }
  }
}
