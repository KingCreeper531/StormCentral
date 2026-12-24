import "server-only";
import { createHash } from "node:crypto";
import type { WeatherAlert } from "../api/types";
import type { HazardsResponse } from "../feeds/hazards";
import { encodePack, measure, PACK_ID_LENGTH, type Box, type HazardPacks, type PackRef } from "../hazard-packs";

/**
 * Lays the hazard map's alerts in packs (lib/hazard-packs.ts). A pack never changes, so whoever has it is done with it:
 * - What's there at first is cut by region, so a phone can get the packs around its place first.
 * - New alerts get a pack of their own, a few kilobytes. When a dozen of those have come together they're laid anew.
 * - A pack that has mostly ended is given up, and what's left of it goes with the new ones.
 */
interface Alert {
  key: string;
  alert: WeatherAlert;
  box: Box;
  weight: number;
}
interface Pack {
  id: string;
  alerts: Alert[];
  box: Box;
  weight: number;
}

/** Outline corners in one pack, about a byte each once compressed: small enough to get those in view first, large enough to be few. */
const FULL = 28_000;
/** What an alert's words weigh, in corners. */
const WORDS = 40;
/** A pack below this counts as a small one, and this many of them are laid together. */
const SMALL = FULL / 4;
const MAX_SMALL = 12;
/** A pack still can be asked for this long after it was last listed: Cloudflare or a slow phone may have the older list. */
const KEEP_MS = 10 * 60_000;

/** Packs by id, as bytes, and until when they're kept. */
const bodies = new Map<string, { bytes: Uint8Array<ArrayBuffer>; until: number }>();
export const packBody = (id: string) => bodies.get(id)?.bytes;

const known = new WeakMap<WeatherAlert, Alert>();
/** An alert by what it says and where: the same one read anew is the same one (other countries' lists are new objects each time). */
function read(alert: WeatherAlert): Alert {
  const before = known.get(alert);
  if (before) return before;
  const { box, points } = measure(alert.geometry);
  const got = { key: createHash("sha1").update(JSON.stringify(alert)).digest("base64url"), alert, box, weight: points + WORDS };
  known.set(alert, got);
  return got;
}

const around = (alerts: readonly Alert[]): Box =>
  alerts.reduce<Box>(([w, s, e, n], { box: b }) => [Math.min(w, b[0]), Math.min(s, b[1]), Math.max(e, b[2]), Math.max(n, b[3])], [Infinity, Infinity, -Infinity, -Infinity]);
const weigh = (alerts: readonly Alert[]) => alerts.reduce((sum, a) => sum + a.weight, 0);

/** Neighbours together: halved across its longer side until each part fits a pack. */
function cut(alerts: Alert[]): Alert[][] {
  const total = weigh(alerts);
  if (total <= FULL || alerts.length < 2) return alerts.length ? [alerts] : [];
  const middle = (a: Alert, side: 0 | 1) => (a.box[side] + a.box[side + 2]!) / 2;
  const spread = (side: 0 | 1) => Math.max(...alerts.map((a) => middle(a, side))) - Math.min(...alerts.map((a) => middle(a, side)));
  const side = spread(0) >= spread(1) ? 0 : 1;
  const sorted = [...alerts].sort((a, b) => middle(a, side) - middle(b, side));
  let at = 0;
  for (let sum = 0; at < sorted.length - 1 && sum < total / 2; at++) sum += sorted[at]!.weight;
  return [...cut(sorted.slice(0, at)), ...cut(sorted.slice(at))];
}

function lay(alerts: Alert[]): Pack {
  const bytes = encodePack(alerts.map((a) => a.alert));
  const id = createHash("sha1").update(bytes).digest("base64url").slice(0, PACK_ID_LENGTH);
  bodies.set(id, { bytes, until: Infinity });
  return { id, alerts, box: around(alerts), weight: weigh(alerts) };
}

/** Keeps the packs of one list of sources. */
export function hazardPacker() {
  let packs: Pack[] = [];
  /** The first whole list is cut anew: before it, the alerts came in helpings, the most dangerous first. */
  let whole = false;
  let last: { from: HazardsResponse; answer: HazardPacks } | undefined;

  return function pack(data: HazardsResponse): HazardPacks {
    if (last?.from === data) return last.answer;
    const { alerts, ...rest } = data;
    if (!whole && !data.failed.length) {
      whole = true;
      packs = [];
    }
    const open = new Map(alerts.map((a) => read(a)).map((a) => [a.key, a]));
    const listed: { pack: Pack; left: Alert[]; gone: number[] }[] = [];
    let small = 0;
    for (const p of packs) {
      const left: Alert[] = [];
      const gone: number[] = [];
      p.alerts.forEach((a, i) => (open.delete(a.key) ? left.push(a) : gone.push(i)));
      if (weigh(left) * 2 < p.weight) for (const a of left) open.set(a.key, a);
      else {
        listed.push({ pack: p, left, gone });
        if (p.weight < SMALL) small++;
      }
    }
    if (open.size && small >= MAX_SMALL) {
      for (const l of listed.filter((l) => l.pack.weight < SMALL)) {
        listed.splice(listed.indexOf(l), 1);
        for (const a of l.left) open.set(a.key, a);
      }
    }
    for (const group of cut([...open.values()])) listed.push({ pack: lay(group), left: group, gone: [] });

    const now = Date.now();
    const still = new Set(listed.map((l) => l.pack.id));
    for (const p of packs) if (!still.has(p.id)) bodies.get(p.id)!.until = now + KEEP_MS;
    for (const id of still) bodies.get(id)!.until = Infinity;
    for (const [id, b] of bodies) if (b.until < now) bodies.delete(id);
    packs = listed.map((l) => l.pack);
    const refs = listed.map(({ pack: { id, box }, gone }): PackRef => ({ id, box: box.map((v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : 0)) as unknown as Box, ...(gone.length && { gone }) }));
    last = { from: data, answer: { ...rest, packs: refs, count: listed.reduce((n, l) => n + l.left.length, 0) } };
    return last.answer;
  };
}
