/**
 * What Environment Canada's files have that its list doesn't yet (canada-cap.ts). The list stays the truth: a file only
 * brings a warning earlier, the higher color of one that got worse, or the newer words of one that goes on: with those a
 * warning that got more regions stays one, for whoever has it open. No file ends, shortens or lowers what the list has,
 * and what the list doesn't confirm within two hours goes again, or after two lists without it if the list had it
 * before. A region that a newer file doesn't name isn't taken for over there: a file says "ended" or "transitioned_out"
 * of one that is. One warning can be in two files at once, each with other regions (seen once: Ontario's winter storm of
 * December 24, 2026, 10:42 UTC, 6 regions and 3).
 *
 * Only for a region that Canada's own table knows, by its number and its name: with that table's outline, which is the
 * list's, and the number that the list's entry will have. So nobody next door is warned, and nobody is told twice. That
 * holds for warnings of whole regions; a storm's own have another number and outline in the list, and never come here
 * (server/canada-feed.ts).
 */
import type { CapRegion } from "./canada-cap";
import type { CanadaList, EcccFeature } from "./canada-list";

/** A file read later than this after it was written brings nothing: the list was up to 12 minutes behind on the day that was measured (December 25, 2026). */
export const LATE_MS = 30 * 60_000;
/** So long the list may take. Were it shorter than the list takes once, a warning in force would go and be told again. */
export const HOLD_MS = 2 * 3_600_000;
/** The list's own times of the same message differ by less than a second. */
const SAME_MS = 2_000;
/** Clocks may be a little off. One from further ahead couldn't be taken back by the next. */
const AHEAD_MS = 5 * 60_000;

export interface Region {
  /** "fea1-905", the last part of the list's ids. */
  number: string;
  name: string;
  province: string;
  geometry: () => NonNullable<EcccFeature["geometry"]>;
}

const LEVELS = ["yellow", "orange", "red"];
const level = (f: EcccFeature) => LEVELS.indexOf(f.properties.risk_colour_en?.trim().toLowerCase() ?? "");
const sentAt = (f: EcccFeature) => Date.parse(f.properties.published || "") || 0;
const endOf = (f: EcccFeature) => Date.parse(f.properties.event_end_datetime || f.properties.expiration_datetime || "");
const over = (f: EcccFeature) => f.properties.status_en?.toLowerCase() === "ended";
const same = (a: string | undefined, b: string) => a?.trim().toLowerCase() === b.trim().toLowerCase();

interface Held {
  feature: EcccFeature;
  clc: string;
  /** When its file was read. */
  at: number;
  /** The list had it there before, in other words. */
  known?: true;
  /** And in force. Should it go from there, Canada took it back, and the file that says so didn't get here. */
  inForce?: true;
  /** The first list since then without it. */
  missing?: string;
}
/** What a restart mustn't lose, or a warning would be taken back and told again. Without outlines: those are the table's. */
export interface Kept {
  held: { id: string; clc: string; at: number; known?: true; inForce?: true; properties: EcccFeature["properties"] }[];
  ended: [id: string, at: number][];
}

export interface Early {
  /** One file's regions. True when it has something that the next answer should have. */
  add(regions: readonly CapRegion[], now: number): boolean;
  /** The list with what the files know before it. */
  join(list: CanadaList, now: number): CanadaList;
  /** All that it knows, and what it knew before the server was started anew. */
  kept(): Kept;
  restore(kept: Kept, now: number): void;
}

/** That the list has now what a file had: how much sooner that was is what the server keeps a record of. */
export interface Caught {
  event: string;
  name: string;
  color: string | null;
  area: string;
  sent: number;
  /** When the file was read, and when the list was first seen with it. */
  file: number;
  list: number;
  /** Whether the list had nothing of that event there before. */
  isNew: boolean;
}

export function earlyOnes(regionOf: (clc: string) => Region | null, caught: (c: Caught) => void = () => {}, changed: () => void = () => {}): Early {
  /** By the id that the list's entry has. */
  const held = new Map<string, Held>();
  /** When a file said that it's over: an older one that is read after it brings nothing back. */
  const ended = new Map<string, number>();
  const fits = (region: Region | null, name: string | undefined, sent: number, now: number, age: number): region is Region => !!region && same(name, region.name) && sent - now <= AHEAD_MS && now - sent < age;

  return {
    add(regions, now) {
      let news = false;
      for (const [id, at] of ended) if (now - at > HOLD_MS) ended.delete(id);
      for (const { event, clc, active, properties } of regions) {
        const region = regionOf(clc);
        const sent = Date.parse(properties.published ?? "");
        if (!fits(region, properties.feature_name_en, sent, now, LATE_MS)) continue;
        const id = `${event}_${region.number}`;
        const before = held.get(id);
        // They can come in any order.
        if ((before && sentAt(before.feature) > sent) || (ended.get(id) ?? 0) >= sent) continue;
        if (!active) {
          // It brings nothing earlier any more. What the list has stays until the list says so.
          ended.set(id, sent);
          held.delete(id);
          news = true;
          continue;
        }
        held.set(id, { feature: { id, geometry: region.geometry(), properties: { ...properties, province: region.province } }, clc, at: now });
        news = true;
      }
      if (news) changed();
      return news;
    },
    join(list, now) {
      if (!held.size) return list;
      const listed = new Map(list.features.map((f) => [f.id, f]));
      const raised = new Map<EcccFeature, EcccFeature>();
      const more: EcccFeature[] = [];
      let news = false;
      for (const [id, one] of held) {
        const { feature } = one;
        const known = listed.get(id);
        const isThere = !!known && sentAt(known) >= sentAt(feature) - SAME_MS;
        const p = feature.properties;
        if (isThere) caught({ event: id.split("_")[0]!, name: p.alert_name_en ?? "", color: p.risk_colour_en ?? null, area: p.feature_name_en ?? "", sent: sentAt(feature), file: one.at, list: now, isNew: !one.known });
        else if (known && !one.known) news = one.known = true;
        if (known) {
          delete one.missing;
          if (!over(known) && !one.inForce) news = one.inForce = true;
        }
        // Twice in a row, as everywhere: a list can lack one between two versions of it. One it never had may take its time.
        const goneThere = !known && one.inForce && !list.partial && list.asOf !== (one.missing ??= list.asOf);
        if (goneThere || isThere || now - sentAt(feature) >= HOLD_MS || endOf(feature) <= now) news = held.delete(id);
        else if (!known) more.push({ ...feature, file: one.inForce ? "on" : "new" });
        else if (over(known)) raised.set(known, { ...feature, file: "new", geometry: known.geometry });
        else if (level(feature) > level(known) || (level(feature) === level(known) && p.alert_type === known.properties.alert_type && same(p.alert_name_en, known.properties.alert_name_en ?? ""))) {
          // Only what is as bad as the list has it or worse, where the list has it, and never with an earlier end.
          const later = endOf(known) > endOf(feature) || !Number.isFinite(endOf(known));
          raised.set(known, { ...feature, file: level(feature) > level(known) ? "worse" : "on", geometry: known.geometry, properties: { ...p, ...(later && { event_end_datetime: known.properties.event_end_datetime, expiration_datetime: known.properties.expiration_datetime }) } });
        }
      }
      if (news) changed();
      if (more.length || raised.size)
        for (const [id, at] of ended) {
          const known = listed.get(id);
          if (known && !over(known) && at > sentAt(known) + SAME_MS) raised.set(known, { ...known, file: "over" });
        }
      return more.length || raised.size ? { ...list, features: [...list.features.map((f) => raised.get(f) ?? f), ...more] } : list;
    },
    kept: () => ({ held: [...held].map(([id, { feature, clc, at, known, inForce }]) => ({ id, clc, at, known, inForce, properties: feature.properties })), ended: [...ended] }),
    restore(kept, now) {
      for (const [id, at] of kept.ended) if (typeof id === "string" && now - at <= HOLD_MS && at - now <= AHEAD_MS) ended.set(id, at);
      for (const { id, clc, at, known, inForce, properties } of kept.held) {
        const region = regionOf(clc);
        const sent = Date.parse(properties.published ?? "");
        if (fits(region, properties.feature_name_en, sent, now, HOLD_MS) && id.endsWith(`_${region.number}`)) held.set(id, { feature: { id, geometry: region.geometry(), properties }, clc, at, ...(known && { known }), ...(inForce && { inForce }) });
      }
    },
  };
}
