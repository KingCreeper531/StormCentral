/** The watcher's files: JSON that only the server's user can read, replaced whole, so there is never half of one. */
import { mkdir, open, readFile, rename } from "node:fs/promises";
import path from "node:path";

export class JsonFile<T> {
  private readonly file: string;
  private writing: Promise<unknown> = Promise.resolve();
  private next: Promise<void> | null = null;

  /** `value`: what to write, asked for when it is written. */
  constructor(
    folder: string,
    name: string,
    private readonly value: () => T,
  ) {
    this.file = path.join(folder, name);
  }

  /** What is in it, or null without one that can be read. */
  async read(): Promise<T | null> {
    try {
      return JSON.parse(await readFile(this.file, "utf8")) as T;
    } catch {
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
    const handle = await open(`${this.file}.new`, "w", 0o600);
    try {
      await handle.writeFile(JSON.stringify(this.value()));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(`${this.file}.new`, this.file);
  }
}
