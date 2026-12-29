"use client";

import { useT } from "@/lib/i18n/use-t";
import { grayOf } from "@/lib/radar/gray-clouds";

const gray = (temp: number) => `rgb(${grayOf(temp)} ${grayOf(temp)} ${grayOf(temp)})`;

/** What the satellite's grays mean: a phone's key has room for it, its map only for the first half. */
export function CloudsKey({ band }: { band: string }) {
  const t = useT();
  return (
    <div className="overlay px-2.5 py-2 text-[0.6875rem] leading-[1.35] text-ink-2">
      <p className="font-semibold text-ink">{t("GOES satellite")}</p>
      {band === "infrared" && <span aria-hidden className="my-1 block h-2 rounded-full" style={{ background: `linear-gradient(to right, ${gray(30)}, ${gray(-75)})` }} />}
      <p>
        {t("Clouds, not rain.")} {band === "infrared" && t("Whiter means higher.")}
      </p>
    </div>
  );
}
