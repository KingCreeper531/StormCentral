/**
 * Joining two sides' changes to the same settings: two tabs of the app, or two
 * devices of one account. Pure; plain JSON values only.
 */
type Obj = Record<string, unknown>;
type Item = Obj & { id: string };

const isObject = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
/** A list of things with ids (places, alerts, presets): compared one by one. */
const isItems = (v: unknown): v is Item[] => Array.isArray(v) && v.length > 0 && v.every((x) => isObject(x) && typeof x.id === "string");
const itemsOrNone = (v: unknown) => v === undefined || (Array.isArray(v) && v.length === 0) || isItems(v);

/** The same JSON, whatever order its fields are in. */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => sameJson(v, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!sameJson(a[k], b[k])) return false;
  return true;
}

/**
 * `mine` and `theirs` both came from `base`: what only one side changed stays
 * changed, setting by setting, and what both changed goes to `clash`.
 */
export function mergeChanges<T>(base: unknown, mine: T, theirs: T, clash: "mine" | "theirs"): T {
  if (sameJson(mine, theirs) || sameJson(mine, base)) return theirs;
  if (sameJson(theirs, base)) return mine;
  if (isObject(mine) && isObject(theirs)) return mergeFields(isObject(base) ? base : {}, mine, theirs, clash) as T;
  if ((isItems(mine) || isItems(theirs)) && itemsOrNone(mine) && itemsOrNone(theirs)) {
    return mergeItems(isItems(base) ? base : [], (mine ?? []) as Item[], (theirs ?? []) as Item[], clash) as T;
  }
  return clash === "mine" ? mine : theirs;
}

function mergeFields(base: Obj, mine: Obj, theirs: Obj, clash: "mine" | "theirs"): Obj {
  const out: Obj = {};
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const v = mergeChanges(base[k], mine[k], theirs[k], clash);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/** In the order of whichever side moved something, else theirs; what the other side added comes last. */
function mergeItems(base: Item[], mine: Item[], theirs: Item[], clash: "mine" | "theirs"): Item[] {
  const by = (list: Item[]) => new Map(list.map((x) => [x.id, x]));
  const [was, here, there] = [by(base), by(mine), by(theirs)];
  const order = (list: Item[]) => list.filter((x) => was.has(x.id) && here.has(x.id) && there.has(x.id)).map((x) => x.id);
  const moved = (list: Item[]) => !sameJson(order(list), order(base));
  const first = moved(mine) && (clash === "mine" || !moved(theirs)) ? mine : theirs;
  const ids = new Set([...first, ...theirs, ...mine].map((x) => x.id));
  return [...ids].map((id) => mergeChanges(was.get(id), here.get(id), there.get(id), clash)).filter((x): x is Item => !!x);
}
