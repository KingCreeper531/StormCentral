"use client";

import { useNow } from "@/hooks/use-now";
import { TOO_OLD_MS, useWorldMap } from "@/hooks/use-world-warnings";
import { trueTime } from "@/lib/feeds/true-time";
import type { WorldMapNow } from "@/lib/world/answers";
import { useT } from "@/lib/i18n/use-t";
import { counts } from "@/lib/world/tells";
import { tellsText } from "@/lib/world/words";
import { PageHead } from "../ui/section";
import { SourceCredit, WorldWarningItem } from "./warning-item";

/** So many of a country's warnings without a place on the map are told here one by one; of any more, the places alone. */
const TOLD_MOST = 30;

/** Which countries' official warnings are here, how fresh each one's are, and what's missing. */
export function WorldCountries() {
  const t = useT();
  const now = useNow(60_000);
  const { data: last, dataUpdatedAt, isError } = useWorldMap(true);
  // Our server no longer answers: what it said then isn't told as if it were now.
  const old = !!last && now - trueTime(dataUpdatedAt) > TOO_OLD_MS;
  const data = old ? ({ off: true, waiting: [], sources: [] } satisfies WorldMapNow) : last;
  const names = new Intl.DisplayNames([t.locale], { type: "region" });
  const rows = (data?.sources ?? []).map((s) => ({ s, name: s.countries.map((c) => names.of(c) ?? c).join(", ") })).sort((a, b) => a.name.localeCompare(b.name, t.locale));
  return (
    <>
      <PageHead title={t("Whose official warnings are here")}>
        {t("Besides the US and Canada, Storm Central shows the official warnings of these countries. From all others we don't get any: nothing shown there doesn't mean there are no warnings.")}
      </PageHead>
      {!data && <p role="status">{isError ? t("The list couldn't be loaded.") : t("Loading")}</p>}
      {data?.off && <p className="font-semibold text-ink">{t("We can't get other countries' warnings right now. That doesn't mean there are none.")}</p>}
      {data && !data.off && <p className="mb-2 font-semibold text-ink">{t("Countries besides the US and Canada: {n}", { n: rows.filter(({ s }) => counts(s.tells, now)).length })}</p>}
      <ul className="divide-y divide-line border-t border-line">
        {rows.map(({ s, name }) => {
          // No map and no place's page has these: here each is told, with its name, level and times.
          const all = s.warnings.filter((w) => !w.area && (!w.ends || Date.parse(w.ends) > now));
          const told = all.slice(0, TOLD_MOST);
          const places = s.undrawn.filter((p) => !told.some((w) => w.where.includes(p)));
          return (
            <li key={s.id} className="space-y-1 py-3 text-sm text-ink-2">
              <h2 className="font-semibold text-ink">{name}</h2>
              <p>{tellsText(s, now, t)}</p>
              {(s.tells.is === "whole" || s.tells.is === "partial") && <p>{t("Warnings out or announced: {n}", { n: s.count })}</p>}
              {told.map((w) => (
                <WorldWarningItem key={w.id} warning={w} places source={s} now={now} />
              ))}
              {places.length > 0 && <p>{t("Their places: {places}.", { places: places.join(", ") })}</p>}
              {s.leavesOut && <p>{t(s.leavesOut)}</p>}
              <SourceCredit source={s} lists />
            </li>
          );
        })}
      </ul>
      {!!data?.waiting.length && (
        <section className="border-t border-line py-3 text-sm text-ink-2">
          <h2 className="font-semibold text-ink">{t("Read, not shown yet")}</h2>
          <p>{t("We wait for a first warning of theirs to compare: {countries}.", { countries: data.waiting.map((c) => names.of(c) ?? c).sort((a, b) => a.localeCompare(b, t.locale)).join(", ") })}</p>
        </section>
      )}
      <p className="mt-3 text-sm text-ink-2">
        {t("These warnings can be some minutes late. In danger, follow the local authorities.")} {t("No notifications come for these warnings.")}
      </p>
    </>
  );
}
