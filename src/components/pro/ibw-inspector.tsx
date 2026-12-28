"use client";

import { alertName } from "@/lib/i18n/alert-name";
import { useT } from "@/lib/i18n/use-t";
import type { WeatherAlert } from "@/lib/api/types";
import { tagLabel } from "@/lib/alerts";
import { endsAt } from "@/lib/alerting/told";
import type { PlaceZone } from "@/lib/clock";
import { ownLine } from "@/lib/own-advice";
import { actionFor, inEnglish, slabLevel } from "@/lib/warning-advice";
import { useNow } from "@/hooks/use-now";
import { InSpanish } from "../daily/in-spanish";
import { AlsoHere } from "../radar/also-here";
import { ibwDetails, TIER_COLOR, type IbwTier } from "@/lib/pro/ibw";

const TIER_LABEL: Record<IbwTier, string> = { base: "Base", considerable: "Considerable", destructive: "Destructive", catastrophic: "Catastrophic" };

const zulu = (iso: string) => {
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? `${String(d.getUTCHours()).padStart(2, "0")}${String(d.getUTCMinutes()).padStart(2, "0")}Z` : "—";
};

/**
 * Hazard polygon inspector: the warning's Impact-Based Warning tags (damage
 * threat, detection, hail and wind) and its HAZARD / SOURCE / IMPACT text,
 * under what the page itself says to do; not for one that is over (a replay's).
 */
export function IbwInspector({ alert, at, timeZone, onClose }: { alert: WeatherAlert; /** The moment on the map: an archive's is long ago. */ at: number; timeZone: PlaceZone; onClose: () => void }) {
  const t = useT();
  const d = ibwDetails(alert);
  const now = useNow();
  const action = endsAt(alert) < now ? "" : slabLevel(alert) ? `${actionFor(alert, t)}.` : ownLine(alert, t);
  return (
    <div className="space-y-3 p-3 text-[12px]">
      <div className="flex items-start gap-2">
        <span className="mt-1 size-3 shrink-0 rounded-sm" style={{ background: alert.color }} aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-ink">{alertName(t.lang, alert)}</h3>
          <p className="truncate text-ink-2" title={alert.areaDesc}>
            {alert.areaDesc}
          </p>
        </div>
        <button type="button" onClick={onClose} className="text-ink-2 hover:text-ink">
          {t("Close")}
        </button>
      </div>
      <InSpanish className="text-[0.8125rem]" />
      {action && (
        <div>
          <p className="text-ink-2">{t("What to do")}</p>
          <p className="text-[0.9375rem] leading-[1.3125rem] font-semibold text-ink">{action}</p>
        </div>
      )}
      <AlsoHere alert={alert} now={at} timeZone={timeZone} />
      <div className="flex flex-wrap gap-1.5">
        <span className="rounded-sm px-1.5 py-0.5 font-semibold text-black" style={{ background: TIER_COLOR[d.tier] }}>
          {t("Damage threat: {tier}", { tier: t(TIER_LABEL[d.tier]) })}
        </span>
        {d.detection && (
          <span className={`rounded-sm px-1.5 py-0.5 font-semibold ${d.detection === "observed" ? "bg-nogo text-white" : "bg-surface-3 text-ink"}`}>
            {t(d.detection === "observed" ? "Tornado observed" : d.detection === "possible" ? "Tornado possible" : "Radar indicated")}
          </span>
        )}
        {alert.tags
          .filter((tag) => !["OBSERVED", "TORNADO POSSIBLE", "CONSIDERABLE", "DESTRUCTIVE"].includes(tag))
          .map((tag) => (
            <span key={tag} className="rounded-sm bg-nogo/20 px-1.5 py-0.5 font-semibold text-nogo">
              {t(tagLabel(tag))}
            </span>
          ))}
      </div>
      <dl className="grid grid-cols-3 gap-1.5">
        <div className="rounded-[4px] bg-surface-2 px-2 py-1">
          <dt className="text-[10px] text-ink-2">{t("Max hail")}</dt>
          <dd className="font-mono">{d.maxHail ? `${d.maxHail}\u00a0in` : "—"}</dd>
        </div>
        <div className="rounded-[4px] bg-surface-2 px-2 py-1">
          <dt className="text-[10px] text-ink-2">{t("Max wind")}</dt>
          <dd className="font-mono">{d.maxWind ?? "—"}</dd>
        </div>
        <div className="rounded-[4px] bg-surface-2 px-2 py-1">
          <dt className="text-[10px] text-ink-2">{t("Expires")}</dt>
          <dd className="font-mono">{zulu(alert.expires)}</dd>
        </div>
      </dl>
      {alert.motion && (
        <p className="font-mono text-ink-2">
          {t("Motion")}: {String(Math.round((alert.motion.headingDeg + 180) % 360)).padStart(3, "0")}° / {Math.round(alert.motion.speedKt)}&nbsp;kt
        </p>
      )}
      {inEnglish(alert, t) && (d.hazard || d.source || d.impact) && <p className="text-ink-2">{t("In English:")}</p>}
      {[
        ["HAZARD", d.hazard],
        ["SOURCE", d.source],
        ["IMPACT", d.impact],
      ].map(([k, v]) =>
        v ? (
          <div key={k}>
            <div className="text-[10px] font-semibold tracking-wide text-ink-2">{k}</div>
            <p className="leading-snug text-ink">{v}</p>
          </div>
        ) : null,
      )}
      {!d.hazard && !d.source && !d.impact && <p className="text-ink-2">{t("This product has no HAZARD / SOURCE / IMPACT section.")}</p>}
    </div>
  );
}
