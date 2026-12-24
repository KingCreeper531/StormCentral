"use client";

import { ArrowDown, ArrowUp, EyeOff, Plus, RotateCcw } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { OpeningModel } from "@/hooks/use-opening";
import { canMoveDailyItem, columnMatters, dailyPage, defaultDailyLayout, moveDailyItem, panelInfo, type DailyColumn, type DailyItem } from "@/lib/daily-layout";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { OpeningLead } from "../opening";
import { PlaceHeader } from "../shell/place-header";
import { Button } from "../ui/button";
import { Segmented } from "../ui/segmented";
import { Arranged, type PanelContext } from "./panels";

const COLUMN_OPTIONS: { value: DailyColumn; label: string }[] = [
  { value: "main", label: "Left" },
  { value: "side", label: "Right" },
  { value: "full", label: "Full" },
];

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
export function Editor({ model, items, hidden, c, onDone }: { model: OpeningModel; items: DailyItem[]; hidden: DailyItem[]; c: PanelContext; onDone: () => void }) {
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
