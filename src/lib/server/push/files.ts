/** The watcher's files: JSON that only the server's user can read, replaced whole, so there is never half of one. */
import { randomUUID } from "node:crypto";
import { mkdir, open, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";

/** What a server that was stopped while it wrote has left is deleted after this long. Nothing takes that long to write. */
const LEFT_MS = 10 * 60_000;

/** Deletes what was begun to be written for a file and not finished: all of it, or what is older than `olderMs`. */
export async function removeUnfinished(folder: string, name: string, olderMs = 0): Promise<void> {
  const names = await readdir(folder).catch(() => []);
  for (const file of names.filter((f) => f.startsWith(`${name}.`) && f.endsWith(".new"))) {
    const at = path.join(folder, file);
    // Another one may have finished or deleted it meanwhile.
    const written = olderMs ? await stat(at).then((s) => s.mtimeMs, () => Infinity) : -Infinity;
    if (Date.now() - written >= olderMs) await rm(at, { force: true });
  }
}

export class JsonFile<T> {
  private readonly file: string;
  private writing: Promise<unknown> = Promise.resolve();
  private next: Promise<void> | null = null;
  private sweptAt = 0;

  /** `value`: what to write, asked for when it is written. */
  constructor(
    private readonly folder: string,
    private readonly name: string,
    private readonly value: () => T,
  ) {
    this.file = path.join(folder, name);
  }

  /** What is in it, or null without one that can be read. */
  async read(): Promise<T | null> {
    try {
      return JSON.parse(await readFile(this.file, "utf8")) as T;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") console.error(`[push] ${this.name} can't be read, so this starts without it: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  /** Done when everything up to now is on the disk. One at a time: whoever asks during one shares the one after it. */
  write(): Promise<void> {
    this.next ??= this.writing.then(() => {
      this.next = null;
      const mine = this.replace();
      this.writing = mine.catch(() => {});
      return mine;
    });
    return this.next;
  }

  private async replace() {
    await mkdir(path.dirname(this.file), { recursive: true, mode: 0o700 });
    // A name of its own: with one for all, two that write at the same time would mix.
    const mine = `${this.file}.${randomUUID()}.new`;
    try {
      const handle = await open(mine, "w", 0o600);
      try {
        await handle.writeFile(JSON.stringify(this.value()));
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(mine, this.file);
    } catch (err) {
      await rm(mine, { force: true }).catch(() => {});
      throw err;
    }
    if (Date.now() - this.sweptAt < LEFT_MS) return;
    this.sweptAt = Date.now();
    await removeUnfinished(this.folder, this.name, LEFT_MS).catch(() => {});
  }
}
