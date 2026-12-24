"use client";

import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { rich } from "../daily/rich";
import { OutsideLink } from "../news/outside-link";

const LINK = "whitespace-nowrap underline underline-offset-2 hover:text-ink pointer-coarse:py-3.5";

/** Under a list of places found (lib/place-search). GeoNames' licence, CC BY 4.0, asks for its name, both links, and to say that the list was changed. */
export function PlaceCredit({ className }: { className?: string }) {
  const t = useT();
  return (
    <p className={cn("text-xs text-pretty text-ink-2", className)}>
      {rich(t("Places: {geonames}, {licence}, and the U.S. Census Bureau and USGS; combined by Storm Central."), {
        geonames: (
          <OutsideLink href="https://www.geonames.org/" className={LINK}>
            GeoNames
          </OutsideLink>
        ),
        licence: (
          <OutsideLink href="https://creativecommons.org/licenses/by/4.0/" className={LINK}>
            CC BY 4.0
          </OutsideLink>
        ),
      })}
    </p>
  );
}
