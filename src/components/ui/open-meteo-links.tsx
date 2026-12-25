"use client";

import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { OutsideLink } from "../news/outside-link";

/**
 * The links of a credit to Open-Meteo, for a sentence that names it (daily/rich). Its licence, CC BY 4.0, asks for one
 * next to its data and one to the licence. Taller to touch without moving lines of small print apart, but not so tall
 * that it lies over the link in the line above: a tap there opened the wrong site.
 */
export function useOpenMeteoLinks(className?: string) {
  const t = useT();
  const link = cn("underline underline-offset-2 hover:text-ink pointer-coarse:py-1.5", className);
  const to = (href: string, text: string) => (
    <OutsideLink href={href} className={link}>
      {text}
    </OutsideLink>
  );
  return {
    /** "Weather data by Open-Meteo.com" */
    openMeteo: to("https://open-meteo.com/", t("Weather data by Open-Meteo.com")),
    /** "Open-Meteo.com" */
    name: to("https://open-meteo.com/", "Open-Meteo.com"),
    licence: to("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0"),
  };
}
