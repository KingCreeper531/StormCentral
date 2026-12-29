import { useMemo } from "react";
import { standIns } from "@/lib/abroad-hours";
import type { WeatherAlert } from "@/lib/api/types";
import { trueTime } from "@/lib/feeds/true-time";
import { formatters } from "@/lib/weather/units";
import type { WorldWarning } from "@/lib/world/types";
import { levelOf, titleOf } from "@/lib/world/words";
import { useAppStore } from "@/store/app-store";
import type { OpeningModel } from "./use-opening";
import { TOO_OLD_MS, useWorldPlace } from "./use-world-warnings";

/** While our server has just started, its list from before is minutes old and the next one seconds away. */
const JUST_NOW_MS = 30 * 60_000;

/**
 * The opening, as a page that calls hours good has to read it: with what another country has out there among the alerts,
 * and while that country's list isn't here, can't be had or is old, "Checking warnings" or "We can't check warnings right
 * now", as for a place in the US. Where nobody's are in our lists, or a list says little (New Zealand's), the words above
 * the page say that (modes/nobody-warns), and the hours stay as the forecast has them.
 */
export function useOutdoors(model: OpeningModel): OpeningModel & { alerts: readonly WeatherAlert[] } {
  const { opening, say } = model;
  const { now, t, units } = say;
  const loc = useAppStore((s) => s.location);
  const { data, dataUpdatedAt, isError, failureCount, fetchStatus } = useWorldPlace(loc, opening.world);
  const fresh = opening.world && !!data && now - trueTime(dataUpdatedAt) <= TOO_OLD_MS ? data : undefined;
  const tells = fresh?.sources.map((s) => s.tells) ?? [];
  const waits = !opening.world
    ? null
    : !fresh
      ? isError || failureCount > 0 || fetchStatus !== "fetching" ? "unknown" : "asking"
      : tells.some((x) => x.is === "silent" || (x.is === "old" && !(x.looking && now - x.asOf < JUST_NOW_MS)))
        ? "unknown"
        : tells.some((x) => x.is === "looking") ? "asking" : null;
  const theirs = useMemo(() => {
    const name = (w: WorldWarning) =>
      [titleOf(w, t), levelOf(w, fresh!.sources.find((s) => s.id === w.source)?.issuer ?? "", t), w.above != null && t("Only above {height}.", { height: formatters(units).height(w.above) }).slice(0, -1)].filter(Boolean).join(" · ");
    return fresh ? standIns(fresh, now, name) : [];
  }, [fresh, now, t, units]);
  return useMemo(
    () => ({
      ...model,
      alerts: theirs.length ? [...opening.alerts, ...theirs] : opening.alerts,
      // Of the NWS's answer nothing counts here: neither its words nor when it came.
      ...(waits && { known: false, asking: waits === "asking" || model.asking, unanswered: waits === "unknown" && !model.asking, checkedAt: 0, opening: { ...opening, notice: null } }),
    }),
    [model, opening, theirs, waits],
  );
}
