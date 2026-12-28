"use client";

import { useNow } from "@/hooks/use-now";
import { useT } from "@/lib/i18n/use-t";
import { untilIn } from "@/lib/weather/view";
import { useLivingStore } from "@/store/living-store";

/** Also in the key (radar/living-key). */
export const PAUSED = "The living map is paused: this device couldn't draw it fast enough.";

/** Under the living map's switch: what it is, and while it's on, of when each part is and which can't be had right now. */
export function LivingNow({ on, covered }: { on: boolean; covered: boolean }) {
  const t = useT();
  return (
    <>
      <p className="label">{t("Snow (NOAA's latest analysis), high rivers and, on the dark map, night with city lights of 2016. Needs a fast device.")}</p>
      {on && <Now covered={covered} />}
    </>
  );
}

function Now({ covered }: { covered: boolean }) {
  const t = useT();
  const { drawn, resting, slow, view, timeZone } = useLivingStore();
  const clock = useNow(60_000);
  const at = (time: number) => untilIn(timeZone, time, clock, t);
  if (covered) return <p className="label mt-1">{t("The satellite map covers it.")}</p>;
  if (resting) return <p className="label mt-1">{t("Off on this device for now: it saves data, or its battery is low.")}</p>;
  if (slow) return <p className="label mt-1">{t(PAUSED)}</p>;
  // Rain, plants and lights are only on the dark map.
  const dark = view?.look === "dark";
  return (
    <div className="label mt-2 space-y-1">
      <p>{t("For the lower 48 states. Key and credits on the map says what it shows and what it can't.")}</p>
      {drawn && (
        <>
          <p>{drawn.snow ? t("Snow on the ground: {time}", { time: at(drawn.snow) }) : t("Snow isn't available right now.")}</p>
          <p>{drawn.rivers ? t("High rivers: measured at {time} or later", { time: at(drawn.rivers) }) : t("River levels aren't available right now.")}</p>
          {dark && <p>{drawn.wet ? t("Rain of the 6 hours until {time}", { time: at(drawn.wet) }) : t("Wet ground isn't available right now.")}</p>}
          {dark && drawn.green && <p>{t("Plants: the 8 days until {day}", { day: new Intl.DateTimeFormat(t.locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(drawn.green) })}</p>}
        </>
      )}
    </div>
  );
}
