"use client";

import { WarnLine } from "../alerts/warn-line";
import { dailyPage } from "@/lib/daily-page";
import { inSamoa } from "@/lib/office-forecast";
import { useAppStore } from "@/store/app-store";
import { OfficeWords } from "./office-words";
import type { StageWidth } from "./stage";
import { InSpanish } from "./in-spanish";
import { Arranged, Chapters, PageFoot, type PanelContext } from "./panels";

export { stayPut } from "@/lib/stay-put";
/** The first screen has these too, once this file is here: in files of their own they came over the line twice. */
export { ForecastSource } from "./forecast-source";
export { TenDays } from "./ten-days";

export interface BelowProps {
  page: ReturnType<typeof dailyPage>;
  width: StageWidth;
  /** Room for a left and a right column. */
  columns: boolean;
  c: PanelContext;
  /** No warning or storm leads the page. */
  quiet: boolean;
  /** The ten days are among the phone's chapters, and with them maybe the forecast's source. */
  outlook: boolean;
  underDays: boolean;
  /** The forecast's source is said nowhere above. */
  source: boolean;
  onCustomize: () => void;
}

/** Daily under its first screen: the details as designed or as arranged, and the foot of the page. */
export function Below({ page, width, columns, c, quiet, outlook, underDays, source, onCustomize }: BelowProps) {
  const phone = width === "phone";
  const { lat, lon } = useAppStore((s) => s.location);
  return (
    <>
      {c.failed && !c.f && inSamoa({ lat, lon }) && <OfficeWords key={`${lat},${lon}`} at={{ lat, lon }} now={c.now} className="mx-4 md:mx-6" />}
      {phone && !quiet && <WarnLine below />}
      {page.designed ? (
        <Chapters shown={page.designed} width={width} quiet={quiet} outlook={outlook} source={underDays} c={{ ...c, feels: phone && !quiet }} />
      ) : (
        <Arranged items={page.saved} wide={columns} c={c} />
      )}
      <PageFoot onCustomize={onCustomize} f={c.f} now={c.now} narrow={phone} source={source} />
      <InSpanish className="mb-4 px-4 text-center text-[0.90625rem] print:hidden" />
    </>
  );
}
