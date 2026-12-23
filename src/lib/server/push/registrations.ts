/**
 * The phones to wake (table `push_registrations`): an address at the push service, the keys to write to that phone
 * alone, and the map squares its places are in. Nothing says whose phone it is or where exactly, and nowhere is it
 * noted who was sent what. The nightly backup leaves the table out (scripts/backup-db.ts).
 *
 * The database has the last word. All of it is also held in memory, for speed, and in a file, for a start without a
 * database.
 */
import { and, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "../../db/client";
import { pushRegistrations } from "../../db/schema";
import { JsonFile } from "./files";
import type { Phone } from "./send";

export interface Registration extends Phone {
  squares: string[];
  /** The kinds it wants, a bit each (news.ts). */
  kinds: number;
  /** 1: warnings. 2: watches, advisories and statements too. */
  level: number;
  /** When the app last registered, in days since 1970. It does every week. */
  seenDay: number;
}

const KEEP_DAYS = 60;
const SLOW_MS = 10_000;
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

/** For a copy of the app that doesn't hold them: the one that does follows within ten minutes. */
export async function removeFromDatabase(id: string) {
  const db = await answered(getDb());
  await answered(db.delete(pushRegistrations).where(eq(pushRegistrations.id, id)));
}

export class Registrations {
  /** Whether there has been anything to read them from yet. */
  known = false;
  private byId = new Map<string, Registration>();
  private bySquare = new Map<string, Set<Registration>>();
  private readonly file: JsonFile<Registration[]>;
  private turn: Promise<unknown> = Promise.resolve();
  /** Gone from here, but maybe not from the database yet. */
  private readonly leaving = new Set<string>();

  constructor(folder: string) {
    this.file = new JsonFile(folder, "registrations.json", () => [...this.byId.values()]);
  }

  get size() {
    return this.byId.size;
  }

  get(id: string) {
    return this.byId.get(id);
  }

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
      const rows = await answered(db.select().from(pushRegistrations));
      const leaving = [...this.leaving];
      const lost = new Set(rows.filter((r) => r.seenDay < dayOf(now) - KEEP_DAYS || leaving.includes(r.id)).map((r) => r.id));
      this.replace(rows.filter((r) => !lost.has(r.id)).map((r) => ({ ...r, squares: JSON.parse(r.squares) as string[] })));
      await this.file.write();
      for (let ids = [...lost]; ids.length; ids = ids.slice(100)) await answered(db.delete(pushRegistrations).where(inArray(pushRegistrations.id, ids.slice(0, 100))));
      for (const id of leaving) this.leaving.delete(id);
    });
  }

  /** A phone registers, or does so again. Rejects without a database: the phone tries again later. */
  put(r: Registration) {
    return this.inTurn(async () => {
      const { id, ...row } = { ...r, squares: JSON.stringify(r.squares) };
      const db = await answered(getDb());
      await answered(
        db.batch([
          // The same address with another token: the app lost its own.
          db.delete(pushRegistrations).where(and(eq(pushRegistrations.endpoint, r.endpoint), ne(pushRegistrations.id, id))),
          db.insert(pushRegistrations).values({ id, ...row }).onConflictDoUpdate({ target: pushRegistrations.id, set: row }),
        ]),
      );
      for (const other of [...this.byId.values()]) if (other.id === id || other.endpoint === r.endpoint) this.drop(other.id);
      this.add(r);
      this.leaving.delete(id);
      // Nobody waits for the file: the database has it.
      this.file.write().catch(() => {});
    });
  }

  /** From memory and the file at once. Rejects while the database still has it. */
  remove(id: string) {
    this.leaving.add(id);
    return this.inTurn(async () => {
      if (this.drop(id)) await this.file.write();
      await removeFromDatabase(id);
      this.leaving.delete(id);
    });
  }

  /** One change after another: what the database is just being asked for would undo the others. */
  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const mine = this.turn.then(work);
    this.turn = mine.catch(() => {});
    return mine;
  }

  private replace(all: Registration[]) {
    this.byId = new Map();
    this.bySquare = new Map();
    for (const r of all) this.add(r);
    this.known = true;
  }

  private add(r: Registration) {
    this.byId.set(r.id, r);
    for (const square of r.squares) this.bySquare.set(square, (this.bySquare.get(square) ?? new Set()).add(r));
  }

  private drop(id: string): boolean {
    const r = this.byId.get(id);
    if (!r) return false;
    this.byId.delete(id);
    for (const square of r.squares) this.bySquare.get(square)?.delete(r);
    return true;
  }
}
