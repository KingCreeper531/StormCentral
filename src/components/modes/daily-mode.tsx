"use client";

import { ArrowDown, ArrowUp, EyeOff, Plus, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { useAirQuality, useForecast } from "@/hooks/queries";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useNow } from "@/hooks/use-now";
import { useOpening, type OpeningModel } from "@/hooks/use-opening";
import { canMoveDailyItem, columnMatters, dailyPage, defaultDailyLayout, moveDailyItem, panelInfo, type DailyColumn, type DailyItem } from "@/lib/daily-layout";
import { withDayChances } from "@/lib/day-chance";
import { useT } from "@/lib/i18n/use-t";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { useAppStore } from "@/store/app-store";
import { ForecastSource } from "../daily/forecast-source";
import { Arranged, Chapters, PageFoot, type PanelContext } from "../daily/panels";
import { rainAhead } from "../daily/rain-section";
import { leads, Stage, useStageWidth } from "../daily/stage";
import { TenDays } from "../daily/ten-days";
import { OpeningLead } from "../opening";
import { useFrameTone } from "../shell/frame-tone";
import { PlaceHeader } from "../shell/place-header";
import { Button } from "../ui/button";
import { FORECAST_PATIENCE_MS, useNeverLoaded } from "../ui/load-failed";
import { Skeleton } from "../ui/misc";
import { Segmented } from "../ui/segmented";

const COLUMN_OPTIONS: { value: DailyColumn; label: string }[] = [
  { value: "main", label: "Left" },
  { value: "side", label: "Right" },
  { value: "full", label: "Full" },
];

/** What the page's drawings are coloured with: rain, a range from low to high, the temperature's curve, and warmer than normal. */
const COLORS = "[--curve:color-mix(in_srgb,var(--color-series-1)_26%,var(--color-ink))] in-data-[theme=dark]:[--curve:color-mix(in_srgb,var(--color-series-1)_14%,var(--color-ink))] [--range:color-mix(in_srgb,var(--color-series-1)_38%,var(--color-ink-2))] [--rain:var(--color-series-1)] [--rain-text:var(--rain)] in-data-[theme=dark]:[--rain-text:color-mix(in_srgb,var(--rain)_72%,var(--color-ink))] [--warm:var(--color-series-2)]";

/** Edit-mode chrome around one panel: its name, move, placement and hide. */
function EditFrame({ item, columns, placed, children }: { item: DailyItem; columns: boolean; /** Left, right or full makes a difference where it stands. */ placed: boolean; children: React.ReactNode }) {
  const t = useT();
  const layout = useAppStore((s) => s.dailyLayout);
  const setLayout = useAppStore((s) => s.setDailyLayout);
  const info = panelInfo(item.id);
  const panel = t(info.label);
  const patch = (p: Partial<DailyItem>) => setLayout(layout.map((x) => (x.id === item.id ? { ...x, ...p } : x)));
  return (
    <div className="min-w-0 rounded-[calc(var(--radius-panel,10px)+4px)] border-2 border-dashed border-accent/50 p-1 vivid:bg-surface-1/80">
      <div className="flex flex-wrap items-center gap-1.5 px-1.5 pt-0.5 pb-1.5">
        <span className="min-w-0 flex-1 basis-28 text-[0.90625rem] break-words leading-5 font-semibold text-ink">
          {panel}
          {"hint" in info && <span className="block note font-normal">{t(info.hint)}</span>}
        </span>
        <Button size="sm" variant="ghost" className="pointer-coarse:min-w-11" aria-label={t("Move {panel} up", { panel })} disabled={!canMoveDailyItem(layout, item.id, -1, columns)} onClick={() => setLayout(moveDailyItem(layout, item.id, -1, columns))}>
          <ArrowUp className="size-4" aria-hidden />
        </Button>
        <Button size="sm" variant="ghost" className="pointer-coarse:min-w-11" aria-label={t("Move {panel} down", { panel })} disabled={!canMoveDailyItem(layout, item.id, 1, columns)} onClick={() => setLayout(moveDailyItem(layout, item.id, 1, columns))}>
          <ArrowDown className="size-4" aria-hidden />
        </Button>
        {/* Placement only matters on wide screens. */}
        {placed ? (
          <Segmented
            className="hidden lg:inline-flex"
            size="sm"
            ariaLabel={t("Where {panel} sits", { panel })}
            value={item.col}
            onChange={(col) => patch({ col })}
            options={COLUMN_OPTIONS.map((o) => ({ ...o, label: t(o.label) }))}
          />
        ) : (
          <span className="hidden note lg:inline">{t("Always full width at the top")}</span>
        )}
        <Button size="sm" variant="ghost" className="pointer-coarse:min-w-11" aria-label={t("Hide {panel}", { panel })} onClick={() => patch({ hidden: true })}>
          <EyeOff className="size-4" aria-hidden />
          <span className="max-sm:sr-only">{t("Hide")}</span>
        </Button>
      </div>
      {/* The panel itself, untouchable while arranging. */}
      <div inert className="pointer-events-none px-2 select-none empty:hidden vivid:px-0">
        {children}
      </div>
    </div>
  );
}

/** While arranging: every panel by itself with its buttons, in the saved order. An official warning stays on top. */
function Editor({ model, items, hidden, c, onDone }: { model: OpeningModel; items: DailyItem[]; hidden: DailyItem[]; c: PanelContext; onDone: () => void }) {
  const t = useT();
  const layout = useAppStore((s) => s.dailyLayout);
  const setLayout = useAppStore((s) => s.setDailyLayout);
  const wide = useMediaQuery("(min-width: 1024px)");
  const page = dailyPage(items);
  return (
    <>
      <div className="on-frame">
        <PlaceHeader />
        <OpeningLead model={model} size="bar" mapped={false} />
      </div>
      {/* Beside the panels, not in a box of its own: it stays in view as far as they go. */}
      <div className="surface sticky top-[calc(var(--topbar-h)+8px)] z-30 mx-4 mt-4 p-3 shadow-lg sm:p-4 md:mx-6">
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 basis-56 text-sm text-ink">
            <span className="font-semibold">{t("Customize Daily.")}</span>{" "}
            <span className="text-ink-2">
              {wide ? t("Move panels with the arrows, choose left, right or full width, or hide the ones you don't need.") : t("Move panels with the arrows or hide the ones you don't need.")}
              {wide && page.top.has("hero") && page.top.has("hourly") && ` ${t("The temperature, rain, hours and radar open the page as one piece: moving one of them lays the page out in two columns, and Reset puts it back.")}`}
            </span>
          </p>
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setLayout(defaultDailyLayout())}>
              <RotateCcw className="size-3.5" aria-hidden />
              {t("Reset")}
            </Button>
            <Button size="sm" variant="primary" onClick={onDone}>
              {t("Done")}
            </Button>
          </div>
        </div>
        {hidden.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
            <span className="mr-1 note">{t("Add back")}</span>
            {hidden.map((x) => (
              <Button key={x.id} size="sm" onClick={() => setLayout(layout.map((y) => (y.id === x.id ? { ...y, hidden: false } : y)))}>
                <Plus className="size-3.5" aria-hidden />
                {t(panelInfo(x.id).label)}
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className="py-4">
        <Arranged
          items={items}
          wide={wide}
          c={c}
          wrap={(item, body) => (
            <EditFrame key={item.id} item={item} columns={wide} placed={columnMatters(items, item.id)}>
              {body}
            </EditFrame>
          )}
        />
        {items.length === 0 && <p className="px-4 py-10 text-center text-sm text-ink-2">{t("Every panel is hidden. Add some back above.")}</p>}
      </div>
    </>
  );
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
  const columns = useMediaQuery("(min-width: 1024px)");
  const [editing, setEditing] = useState(false);
  // Today's chance of rain is for the hours still to come: as each one ends, not only when the forecast loads again.
  const hour = now - (now % 3_600_000);
  const f = useMemo(() => forecast.data && withDayChances(forecast.data, null, hour), [forecast.data, hour]);

  const visible = layout.filter((x) => !x.hidden);
  const has = (id: DailyItem["id"]) => visible.some((x) => x.id === id);
  const page = dailyPage(visible);
  // Our own storm tracking leads only where it's part of the opening; moved down the page, it's shown there.
  const model = useOpening({ estimate: !editing && page.top.has("storms") });
  const storm = leads(model);
  useFrameTone(editing ? "frame" : model.tone);

  // Offline, the request waits for the connection instead of failing.
  const failed = useNeverLoaded(forecast, FORECAST_PATIENCE_MS);
  const resetKey = f ? `${f.lat},${f.lon}` : "loading";
  const c: PanelContext = { f, failed, air: air.data, now, estimate: has("storms"), spotters: COMMUNITY_ENABLED && has("reports"), stern: storm };
  const phone = width === "phone";

  if (editing)
    return (
      <div className={COLORS}>
        <Editor model={model} items={visible} hidden={layout.filter((x) => x.hidden)} c={c} onDone={() => setEditing(false)} />
        {f && !has("hero") && <ForecastSource f={f} now={now} className="px-4 pb-6 md:px-6 vivid:bg-surface-1 vivid:py-2" />}
      </div>
    );

  const outlook = page.top.has("outlook");
  /** Where the forecast's source is said and chosen: with the current conditions, on a phone under the rain or the ten days, and at the foot of the page when none of them is there. */
  const underRain = phone && storm && !!f && page.top.has("nowcast") && rainAhead(f, now).known;
  const underDays = phone && !underRain && outlook;
  const withHero = has("hero") && !(phone && page.top.has("hero"));

  return (
    <div className={COLORS} aria-busy={!f && !failed}>
      <Stage
        model={model}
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
          <div className="mx-6 border-t border-line">{f ? <TenDays f={f} now={now} stern={storm} /> : <Skeleton className="my-4 h-[3.75rem]" />}</div>
        </section>
      )}
      {page.designed ? (
        <Chapters shown={page.designed} width={width} quiet={!storm} outlook={phone && outlook} source={underDays} c={{ ...c, feels: phone && storm }} />
      ) : (
        <Arranged items={page.saved} wide={columns} c={c} />
      )}
      <PageFoot onCustomize={() => setEditing(true)} f={f} now={now} narrow={phone} source={!underRain && !underDays && !withHero} />
    </div>
  );
}

