import { getJson, qs } from "../api/http";
import type { NameSquare } from "./squares";

/** Longer: whoever stands in for this one would be told the exact position. The place is shown without its name meanwhile. */
const NAME_MS = 20_000;

/** The squares around the last few positions: a drive through one asks for it once. */
const squares = new Map<number, Promise<NameSquare>>();
const KEPT = 6;

export function squareAt(id: number): Promise<NameSquare> {
  const had = squares.get(id);
  if (had) return had;
  const asked = getJson<NameSquare>(`/api/places/names?${qs({ square: id })}`, { timeoutMs: NAME_MS });
  squares.set(id, asked);
  asked.catch(() => squares.delete(id));
  if (squares.size > KEPT) squares.delete(squares.keys().next().value!);
  return asked;
}
