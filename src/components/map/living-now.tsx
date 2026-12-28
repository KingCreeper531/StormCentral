"use client";

import { useNow } from "@/hooks/use-now";
import { useT } from "@/lib/i18n/use-t";
import { issuedIn, untilIn } from "@/lib/weather/view";
import { useLivingStore } from "@/store/living-store";
import { useMapStyleStore } from "@/store/map-style-store";
import { Toggle } from "../ui/toggle";

/** Also in the key (radar/living-key). */
export const PAUSED = "The living map is paused: this device couldn't draw it fast enough.";
export const GRAYS = "The ground is plain while the radar shows this product: snow and city lights could be taken for its colors.";

export function LivingSwitch({ covered }: { covered: boolean }) {
  const t = useT();
  const on = useMapStyleStore((s) => s.style.living);
  const set = useMapStyleStore((s) => s.setStyle);
  return (
    <>
      <Toggle label={t("Living map")} checked={on} onChange={(living) => set({ living })} />
      <LivingNow on={on} covered={covered} />
    </>
  );
}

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
          {(view?.grays || drawn.snow !== undefined) && <p>{view?.grays ? t(GRAYS) : drawn.snow ? t("Snow on the ground: {time}", { time: at(drawn.snow) }) : t("Snow isn't available right now.")}</p>}
          <p>{drawn.rivers ? t("High rivers: measured at {time} or later", { time: issuedIn(timeZone, drawn.rivers, clock, t) }) : t("River levels aren't available right now.")}</p>
          {dark && drawn.wet !== undefined && <p>{drawn.wet ? t("Rain of the 6 hours until {time}", { time: at(drawn.wet) }) : t("Wet ground isn't available right now.")}</p>}
          {dark && drawn.green && <p>{t("Plants: the 8 days until {day}", { day: new Intl.DateTimeFormat(t.locale, { month: "short", day: "numeric", timeZone: "UTC" }).format(drawn.green) })}</p>}
        </>
      )}
    </div>
  );
}
