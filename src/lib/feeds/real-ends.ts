import { HttpError } from "../api/http";
import { cached } from "./cache";
import type { PointWarning } from "./storm-history-parse";
import { iemTime } from "./storm-parse";
import { upstreamJson } from "./upstream";

/**
 * IEM's list of a place's warnings has each one's end as its first outline gave it. A flash flood warning can be extended
 * (SHV 34 of December 11, 2021: first until 06:15 UTC, then until 07:00), and by that list it would be over while it's still in effect.
 * So flash flood warnings are asked for one by one. `which`: only those. Throws when one can't be had.
 */
export async function withRealEnds(warnings: readonly PointWarning[], which: (w: PointWarning) => boolean = () => true): Promise<PointWarning[]> {
  return Promise.all(
    warnings.map(async (w) => {
      if (w.key?.kind !== "FF" || !which(w)) return w;
      const { wfo, year, number } = w.key;
      const end = await cached(`real-end:${wfo}-${year}-${number}`, 300_000, async () => {
        const e = (await upstreamJson<unknown>(`https://mesonet.agron.iastate.edu/json/vtec_event.py?wfo=${wfo}&year=${year}&phenomena=FF&significance=W&etn=${number}`, { timeoutMs: 20_000, picked: true })) as { utc_expire?: unknown } | null;
        const at = iemTime(e?.utc_expire);
        if (!at) throw new HttpError("The warnings archive sent something else", 502);
        return at;
      });
      return { ...w, expires: end };
    }),
  );
}
