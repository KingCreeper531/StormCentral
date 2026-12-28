import { getJson } from "../api/http";

/** One of the app's own lists (public/water), once for the whole visit. After a failure it's asked for anew. */
export function listOnce<Row, T>(file: string, read: (row: Row) => T): () => Promise<T[]> {
  let list: Promise<T[]> | null = null;
  return () =>
    (list ??= getJson<Row[]>(file, { timeoutMs: 30_000 })
      .then((rows) => rows.map(read))
      .catch((err: unknown) => {
        list = null;
        throw err;
      }));
}
