/** Reads the big public tile files (Protomaps' daily map of the world, Overture's buildings and addresses) by byte range. */
import { gunzipSync } from "node:zlib";
import { findEntry, idsUnder, readEntries, readHeader, START_BYTES, type Entry, type Header } from "../../src/lib/own-map/pmtiles";
import { getBytes } from "./net";

/** Pieces closer together than this are fetched as one, and never more than this much at once. */
const GAP = 64 * 1024;
const MOST = 32 * 1024 * 1024;

export interface SourceTile {
  id: number;
  /** As stored: gzipped. */
  data: Uint8Array;
}

export class Source {
  private lists = new Map<number, Promise<Entry[]>>();
  /** What has been fetched so far, in bytes. */
  bytes = 0;
  private constructor(
    readonly url: string,
    readonly header: Header,
    private readonly root: Entry[],
  ) {}

  static async open(url: string): Promise<Source> {
    const start = await getBytes(url, 0, START_BYTES);
    const header = readHeader(start);
    return new Source(url, header, readEntries(gunzipSync(start.subarray(header.rootOffset, header.rootOffset + header.rootLength))));
  }

  private get(offset: number, length: number) {
    this.bytes += length;
    return getBytes(this.url, offset, length);
  }

  private list(e: Entry): Promise<Entry[]> {
    let p = this.lists.get(e.offset);
    if (!p) {
      p = this.get(this.header.leafOffset + e.offset, e.length).then((b) => readEntries(gunzipSync(b)));
      p.catch(() => this.lists.delete(e.offset));
      this.lists.set(e.offset, p);
      // Neighbours share them; far ones aren't needed again.
      if (this.lists.size > 200) this.lists.delete(this.lists.keys().next().value!);
    }
    return p;
  }

  /** Every entry with a tile numbered from `from` up to `to`. */
  private async entries(from: number, to: number, list = this.root): Promise<Entry[]> {
    const out: Entry[] = [];
    for (let i = 0; i < list.length; i++) {
      const e = list[i]!;
      if (e.id >= to) break;
      const end = e.run ? e.id + e.run : (list[i + 1]?.id ?? Infinity);
      if (end <= from) continue;
      if (e.run) out.push(e);
      else out.push(...(await this.entries(from, to, await this.list(e))));
    }
    return out;
  }

  /** The tiles of zoom `z` inside a tile farther out, in the order of their numbers. Equal ones share their data. */
  async under(z: number, parent: readonly [number, number, number]): Promise<SourceTile[]> {
    if (z < this.header.minZoom || z > this.header.maxZoom) return [];
    const [from, to] = idsUnder(z, parent);
    const entries = await this.entries(from, to);
    const data = await this.read(entries);
    return entries.flatMap((e) => {
      const out: SourceTile[] = [];
      for (let id = Math.max(e.id, from); id < Math.min(e.id + e.run, to); id++) out.push({ id, data: data.get(e.offset)! });
      return out;
    });
  }

  /** Which tiles of zoom `z` there are inside one farther out: runs of numbers that share a tile, by where it lies. */
  async there(z: number, parent: readonly [number, number, number]): Promise<{ from: number; to: number; offset: number; length: number }[]> {
    const [from, to] = idsUnder(z, parent);
    return (await this.entries(from, to)).map((e) => ({ from: Math.max(e.id, from), to: Math.min(e.id + e.run, to), offset: e.offset, length: e.length }));
  }

  async tile(id: number): Promise<Uint8Array | null> {
    let list = this.root;
    for (;;) {
      const e = findEntry(list, id);
      if (!e) return null;
      if (e.run) return this.get(this.header.dataOffset + e.offset, e.length);
      list = await this.list(e);
    }
  }

  private async read(entries: readonly Entry[]): Promise<Map<number, Uint8Array>> {
    const wanted = [...new Map(entries.map((e) => [e.offset, e])).values()].sort((a, b) => a.offset - b.offset);
    const out = new Map<number, Uint8Array>();
    for (let i = 0; i < wanted.length; ) {
      const start = wanted[i]!.offset;
      let end = start + wanted[i]!.length;
      let j = i + 1;
      for (; j < wanted.length; j++) {
        const e = wanted[j]!;
        if (e.offset - end > GAP || e.offset + e.length - start > MOST) break;
        end = Math.max(end, e.offset + e.length);
      }
      const piece = await this.get(this.header.dataOffset + start, end - start);
      for (; i < j; i++) out.set(wanted[i]!.offset, piece.subarray(wanted[i]!.offset - start, wanted[i]!.offset - start + wanted[i]!.length));
    }
    return out;
  }
}
