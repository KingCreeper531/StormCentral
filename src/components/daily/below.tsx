"use client";

import { dailyPage } from "@/lib/daily-layout";
import type { StageWidth } from "./stage";
import { Arranged, Chapters, PageFoot, type PanelContext } from "./panels";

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
  return (
    <>
      {page.designed ? (
        <Chapters shown={page.designed} width={width} quiet={quiet} outlook={outlook} source={underDays} c={{ ...c, feels: phone && !quiet }} />
      ) : (
        <Arranged items={page.saved} wide={columns} c={c} />
      )}
      <PageFoot onCustomize={onCustomize} f={c.f} now={c.now} narrow={phone} source={source} />
    </>
  );
}
