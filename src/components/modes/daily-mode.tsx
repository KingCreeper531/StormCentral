"use client";

import { Component, useEffect, useMemo, useState } from "react";
import { useForecast } from "@/hooks/queries";
import { useAirQuality } from "@/hooks/queries";
import { useDialogPart } from "@/hooks/use-dialog-part";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useNow } from "@/hooks/use-now";
import { useNowWord } from "@/hooks/use-now-word";
import { useOpening } from "@/hooks/use-opening";
import { meanwhile, useKeptPart } from "@/hooks/use-kept-part";
import { useSoon } from "@/hooks/use-soon";
import type { DailyItem } from "@/lib/daily-layout";
import { dailyPage } from "@/lib/daily-page";
import { keepView } from "@/lib/keep-view";
import { withDayChances } from "@/lib/day-chance";
import { useT } from "@/lib/i18n/use-t";
import { haveForecastCode } from "@/lib/forecast-code";
import * as forecastLoad from "@/lib/forecast-load";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { useAppStore } from "@/store/app-store";
import { ForecastSource } from "../daily/source-part";
import { Doubt } from "../daily/doubt";
import type { PanelContext } from "../daily/panels";
import { rainAhead } from "../daily/rain-section";
import { leads, Stage, useDoubt, useStageWidth, wary } from "../daily/stage";
import { useFrameTone } from "../shell/frame-tone";
import { FORECAST_PATIENCE_MS, useNeverLoaded } from "../ui/load-failed";
import { DialogWaits } from "../ui/dialog-waits";
import { Skeleton } from "../ui/misc";
import { PartFailed } from "../ui/part-failed";

/** What the page's drawings are coloured with: rain, a range from low to high, the temperature's curve, and warmer than normal. */
const COLORS = "[--curve:color-mix(in_srgb,var(--color-series-1)_26%,var(--color-ink))] in-data-[theme=dark]:[--curve:color-mix(in_srgb,var(--color-series-1)_14%,var(--color-ink))] [--range:color-mix(in_srgb,var(--color-series-1)_38%,var(--color-ink-2))] [--rain:var(--color-series-1)] [--rain-text:var(--rain)] in-data-[theme=dark]:[--rain-text:color-mix(in_srgb,var(--rain)_72%,var(--color-ink))] [--warm:var(--color-series-2)]";

haveForecastCode(forecastLoad);

/** Comes with the lower part of the page: without that nobody has scrolled. */
let stayPut: (typeof import("../daily/below"))["stayPut"] | undefined;
const loadBelow = () =>
  import("../daily/below").then((m) => ((stayPut = m.stayPut), m.Below));
/** On a phone they come with the lower part; on a wide screen they're under the first screen as well. */
const loadDays = () => import("../daily/below").then((m) => m.TenDays);
const loadEditor = () => import("../daily/editor").then((m) => m.Editor);

/** What somebody reads further down stays where it is when a warning comes or goes (`storm`) and the page changes around it (lib/stay-put). A class: only that can look right before the page changes. */
class Still extends Component<{ storm: boolean; children: React.ReactNode }> {
  getSnapshotBeforeUpdate(was: { storm: boolean }) {
    return (was.storm !== this.props.storm && stayPut?.()) || null;
  }
  componentDidUpdate(_: unknown, __: unknown, putBack: (() => void) | null) {
    putBack?.();
  }
  render() {
    return this.props.children;
  }
}

/**
 * The day at a place. What matters most leads: a warning with the live map
 * beside it, or on a quiet day the temperature and the hours. Under it the
 * band (now, the next hours' rain, the hours, ten days) and the details.
 *
 * People can reorder the panels, place them in the left or right column (or
 * full width) on wide screens, hide them and bring them back; lib/daily-layout
 * says how such a page is drawn. Official warnings are there whatever is hidden.
 */
export function DailyMode() {
  const t = useT();
  const forecast = useForecast();
  const air = useAirQuality();
  const now = useNow(60_000);
  const layout = useAppStore((s) => s.dailyLayout);
  const width = useStageWidth();
  const columns = useMediaQuery("(min-width: 64rem)");
  const [step, setEditing] = useState<boolean | "done">(false);
  const customizing = step === true;
  useEffect(() => keepView(() => (customizing ? null : {})), [customizing]);
  useEffect(() => {
    if (step === "done") document.getElementById("customize-daily")?.focus({ preventScroll: true });
  }, [step]);
  const { Part: Editor, failed: editorFailed, gone: editorGone, retry: retryEditor } = useDialogPart(loadEditor, customizing);
  const editing = customizing && !!Editor;
  // Today's chance of rain is for the hours still to come: as each one ends, not only when the forecast loads again.
  const hour = now - (now % 3_600_000);
  const f = useNowWord(useMemo(() => forecast.data && withDayChances(forecast.data, null, hour), [forecast.data, hour]), now, layout.some((x) => x.id === "radar" && !x.hidden));

  // What stands in when Open-Meteo doesn't answer: its code is there before it's needed, or an outage of ours could keep it away.
  const quiet = useSoon() && !!f;
  useEffect(() => {
    if (quiet) void forecastLoad.nwsReady();
  }, [quiet]);

  const visible = layout.filter((x) => !x.hidden);
  const has = (id: DailyItem["id"]) => visible.some((x) => x.id === id);
  const page = dailyPage(visible);
  // Our own storm tracking leads only where it's part of the opening; moved down the page, it's shown there.
  const model = useOpening({ estimate: !editing && page.top.has("storms") });
  const storm = leads(model);
  // An airport nearby has rain or snow that the forecast doesn't: nothing on the page says that it's dry, as long as the report counts.
  const unsure = useDoubt(model, f);
  useFrameTone(editing ? "frame" : model.tone);

  // Offline, the request waits for the connection instead of failing.
  const failed = useNeverLoaded(forecast, FORECAST_PATIENCE_MS);
  const resetKey = f ? `${f.lat},${f.lon}` : "loading";
  const c: PanelContext = { f, failed, air: air.data, now, estimate: has("storms"), spotters: COMMUNITY_ENABLED && has("reports"), stern: storm, warned: unsure != null || wary(model), wary: wary(model) };
  const phone = width === "phone";
  // A phone shows none of it at first: the temperature and the hours come before its code.
  const { Part: Below, failed: belowFailed, gone: belowGone, retry: retryBelow } = useKeptPart(loadBelow, !phone || !page.designed || !!f || failed);

  const outlook = page.top.has("outlook");
  const { Part: TenDays, ...daysComing } = useKeptPart(loadDays, !phone && outlook);
  const daysWords = f && meanwhile(t, daysComing, t("10-day forecast"));

  // The page as it is stays until the tools are there.
  if (editing)
    return (
      <Doubt value={unsure}>
        <div className={COLORS}>
          <Editor model={model} items={visible} hidden={layout.filter((x) => x.hidden)} c={c} onDone={() => setEditing("done")} />
          {f && !has("hero") && <ForecastSource f={f} now={now} className="px-4 pb-6 md:px-6 vivid:bg-surface-1 vivid:py-2" />}
        </div>
      </Doubt>
    );

  /** Where the forecast's source is said and chosen: with the current conditions, on a phone under the rain or the ten days, and at the foot of the page when none of them is there. */
  const underRain = phone && storm && !!f && page.top.has("nowcast") && rainAhead(f, now, unsure != null).known;
  const underDays = phone && !underRain && outlook;
  const withHero = has("hero") && !(phone && page.top.has("hero"));

  return (
    <Doubt value={unsure}>
      <Still storm={storm}>
        <div className={COLORS} aria-busy={!f && !failed}>
          <Stage
            // With the alert of the snow or ice that falls, which isn't left behind "1 more".
            model={f?.current.led?.(model, now) ?? model}
            f={f}
            air={air.data}
            airFailed={air.isError}
            now={now}
            width={width}
            top={page.top}
            failed={failed ? forecast : null}
            spotters={c.spotters}
            details={page.designed?.has("conditions") ?? false}
            resetKey={resetKey}
          />
          {!phone && outlook && !failed && (
            <section aria-labelledby="ten-days" className="vivid:bg-surface-1">
              <h2 id="ten-days" className="sr-only">
                {t("10-day forecast")}
              </h2>
              <div className="mx-6 border-t border-line">{f && TenDays ? <TenDays f={f} now={now} stern={storm} warned={c.warned} /> : daysWords ? <p role="status" className="my-4 min-h-[3.75rem] text-sm text-ink-2">{daysWords}</p> : <Skeleton className="my-4 h-[3.75rem]" />}</div>
            </section>
          )}
          {Below ? (
            <Below
              page={page}
              width={width}
              columns={columns}
              c={c}
              quiet={!storm}
              outlook={phone && outlook}
              underDays={underDays}
              source={!underRain && !underDays && !withHero}
              onCustomize={() => setEditing(true)}
            />
          ) : belowFailed ? (
            <PartFailed text={t("{page} couldn't be loaded. Check your connection.", { page: t("More detail") })} gone={belowGone} onRetry={retryBelow} className="min-h-64" />
          ) : (
            <Skeleton className="mx-4 my-4 h-96 md:mx-6" />
          )}
          {customizing && <DialogWaits name={t("Customize this page")} text={t("This couldn't be loaded. Check your connection.")} failed={editorFailed} gone={editorGone} onRetry={retryEditor} onClose={() => setEditing(false)} />}
        </div>
      </Still>
    </Doubt>
  );
}

