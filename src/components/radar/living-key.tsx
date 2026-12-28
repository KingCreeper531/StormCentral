"use client";

import { useNow } from "@/hooks/use-now";
import { useFormat } from "@/hooks/use-format";
import { FLOOD_COLOR, FLOOD_LABEL, RIVER_BANKS } from "@/lib/flood-looks";
import { useT } from "@/lib/i18n/use-t";
import { snowColor } from "@/lib/living/looks";
import { REACH_MILES } from "@/lib/living/now";
import { issuedIn } from "@/lib/weather/view";
import { GRAYS, PAUSED } from "../map/living-now";
import { useLivingStore } from "@/store/living-store";

/** How deep the snow of each step is in the picture (lib/server/living: DEPTHS), in the middle of the step. */
const STEPS = [90, 155, 225].map((v) => v / 255) as [number, number, number];

/** What the living map's colors mean, what isn't on it, and what can't be had right now. */
export function LivingKey() {
  const t = useT();
  const fmt = useFormat();
  const clock = useNow(60_000);
  const { drawn, slow, view, timeZone } = useLivingStore();
  if (slow) return <p className="border-t border-line pt-3">{t(PAUSED)}</p>;
  if (!drawn || !view?.home) return null;
  const inches = fmt.units.precip === "in";
  const [least, less, more] = inches ? ["0.4\u00a0in", "4\u00a0in", "20\u00a0in"] : ["1\u00a0cm", "10\u00a0cm", "50\u00a0cm"];
  const near = fmt.units.distance === "mi" ? `${REACH_MILES}\u00a0mi` : `${Math.round(REACH_MILES * 1.609)}\u00a0km`;
  const depths = [t("{from} to {to}", { from: least, to: less }), t("{from} to {to}", { from: less, to: more }), t("Over {depth}", { depth: more })];
  const dark = view.look === "dark";
  return (
    <div className="space-y-2.5 border-t border-line pt-3">
      <h4 className="font-semibold text-ink">{t("Living map: the lower 48 states")}</h4>
      {view.field && <p>{t("Under what covers the whole map (a model's field, waves or the snow map) the ground is plain.")}</p>}
      {view.grays ? (
        <p>{t(GRAYS)}</p>
      ) : drawn.snow ? (
        <div>
          <p>{t("Snow on the ground, NOAA's analysis of {time}. What fell or melted since isn't on it.", { time: issuedIn(timeZone, drawn.snow, clock, t) })}</p>
          <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
            {/* On light maps all snow is white. */}
            {dark ? depths.map((words, i) => <Step key={words} color={snowColor(view.look, STEPS[i]!, view.night)}>{words}</Step>) : <Step color={snowColor(view.look, STEPS[1], 0)}>{t("Snow")}</Step>}
          </ul>
          <p className="mt-1">{t("Under {depth} isn't drawn.", { depth: least })}</p>
          <p className="mt-1">{t(dark ? "No snow is drawn under rain or snow on the radar or near storm warnings, so that they stay clear. There can be snow there." : "No snow is drawn under rain or snow on the radar, so that it stays clear. There can be snow there.")}</p>
        </div>
      ) : (
        drawn.snow === null && <p>{t("Snow isn't available right now.")}</p>
      )}
      {!drawn.rivers ? (
        <p>{t("River levels aren't available right now.")}</p>
      ) : (
        view.close && (
          <div>
            <p>{t("High rivers, as measured at their gauges in the last 3 hours, not the forecast")}</p>
            {view.rivers.length > 0 && (
              <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                {view.rivers.map((l) => (
                  <Step key={l} color={FLOOD_COLOR[l]} thin>
                    {t(FLOOD_LABEL[l])}
                  </Step>
                ))}
              </ul>
            )}
            <p className="mt-1">{t("Not every river in flood is colored: many have no gauge, or one we can't show, and lakes never are. Go by the warnings.")}</p>
            {view.rivers.length > 0 && <p className="mt-1">{t("Shown within about {distance} of the gauge, which is our guess. Farther off it can be different.", { distance: near })}</p>}
          </div>
        )
      )}
      {dark && !view.grays && (drawn.wet || drawn.green) && <p>{[drawn.wet && t("Darker ground: rain of the last 6 hours."), drawn.green && t("Greener: plants, the last 8 days.")].filter(Boolean).join(" ")}</p>}
      {dark && !view.grays && drawn.wet === null && <p>{t("Wet ground isn't available right now.")}</p>}
      {view.lights && <p>{t("City lights: NASA, 2016. Not live, so they don't show power cuts.")}</p>}
    </div>
  );
}

function Step({ color, thin = false, children }: React.PropsWithChildren<{ color: string; thin?: boolean }>) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden className={thin ? "h-1 w-4 rounded-full" : "h-3 w-4 rounded-[2px] border border-line-strong"} style={{ background: color, ...(thin && { boxShadow: `0 0 0 1.5px ${RIVER_BANKS}` }) }} />
      {children}
    </li>
  );
}
