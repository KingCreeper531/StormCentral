"use client";

import { AppWindow, ArrowLeft, EyeOff, Maximize, Square } from "lucide-react";
import { useNow } from "@/hooks/use-now";
import { heldOldStorm } from "@/lib/broadcast/held";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAirStore } from "@/store/air-store";
import { useAppStore } from "@/store/app-store";
import { Tabs } from "../../ui/tabs";
import { KeyCap } from "../control-bits";
import { keysToPage, toggleHeld, useDeskUi } from "../desk-ui";
import { canOpenPicture, fullScreenPicture, isThere, showPictureWindow, usePicture } from "../picture-window";
import { trueTime } from "@/lib/feeds/true-time";
import { useGoOnAir } from "./go-on-air";

/** One of the buttons along the top. */
function BarButton({ icon, cap, main, className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: React.ReactNode; cap?: string; main?: boolean }) {
  return (
    <button
      type="button"
      aria-keyshortcuts={cap}
      className={cn(
        "inline-flex h-10 shrink-0 items-center gap-2 rounded-[var(--radius-control)] border px-3.5 text-[14.5px] font-semibold whitespace-nowrap transition-colors pointer-coarse:h-11",
        main ? "border-frame-ink bg-frame-ink text-frame hover:opacity-90" : "border-line bg-surface-3 text-ink hover:border-line-strong",
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
      {cap && <KeyCap>{cap}</KeyCap>}
    </button>
  );
}

function GoButton() {
  const t = useT();
  const { go } = useGoOnAir();
  return (
    <BarButton main icon={<AppWindow className="size-[17px] shrink-0" aria-hidden />} onClick={go} className="ml-2">
      {t("Go on air")}
    </BarButton>
  );
}

const minutes = (since: number, now: number) => Math.max(0, Math.floor((now - trueTime(since)) / 60_000));

/** "18 min", "1 h 05 min". */
export function howLong(since: number, now: number, t: ReturnType<typeof useT>): string {
  const m = minutes(since, now);
  return m < 60 ? t("{n} min", { n: m }) : t("{h} h {m} min", { h: Math.floor(m / 60), m: String(m % 60).padStart(2, "0") });
}

/** Along the top of the controls: the way out, setting up or running, whether it's on air, and the end of the broadcast. */
export function DeskBar({ onLeave }: { onLeave: () => void }) {
  const t = useT();
  const { tab, setTab, ask } = useDeskUi();
  const since = useAirStore((s) => s.since);
  const now = useNow(15_000);
  const own = canOpenPicture();
  const icon = "size-[17px] shrink-0";
  return (
    <header onClick={keysToPage} className="on-frame flex min-h-[calc(60px+env(safe-area-inset-top))] flex-wrap items-stretch gap-x-[18px] bg-frame pt-[env(safe-area-inset-top)] pr-[max(24px,env(safe-area-inset-right))] pl-[max(24px,env(safe-area-inset-left))] text-ink max-lg:pr-[max(14px,env(safe-area-inset-right))] max-lg:pl-[max(14px,env(safe-area-inset-left))]">
      <button type="button" onClick={onLeave} className="-ml-1 flex min-h-[52px] items-center gap-2 border-r border-line pr-[18px] pl-1 text-[15px] font-semibold text-ink-2 hover:text-ink">
        <ArrowLeft className="size-[18px]" aria-hidden />
        {t("Leave")}
      </button>
      <h1 className="flex items-center gap-3 text-[17px] font-[650] max-xl:gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- the app's own icon */}
        <img src="/icon.svg" alt="" className="size-8 max-sm:hidden" />
        {t("Broadcast")}
      </h1>
      {own && (
        <Tabs
          ariaLabel={t("Broadcast")}
          value={tab}
          onChange={setTab}
          items={[
            { value: "setup", label: t("Set up") },
            { value: "run", label: t("Run") },
          ]}
          className="self-stretch gap-x-0 [&>button]:mb-0 [&>button]:h-auto [&>button]:min-h-11 [&>button]:border-t-[3px] [&>button]:border-t-transparent [&>button]:border-b-[3px] [&>button]:px-[18px] [&>button]:text-[15.5px] [&>button]:font-semibold [&>button[aria-selected=true]]:border-b-frame-mark"
        />
      )}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2 py-2">
        {since == null ? (
          <>
            <p className="flex items-center gap-2.5 text-[14px] text-ink-2 max-sm:hidden">
              <EyeOff className="size-[18px] shrink-0" aria-hidden />
              {t("Not on air. Nobody sees this page.")}
            </p>
            {tab === "run" && (
              <GoButton />
            )}
          </>
        ) : (
          <>
            <p className="mr-1 inline-flex h-8 items-center rounded-[5px] bg-frame-ink px-[11px] text-[14.5px] font-[750] whitespace-nowrap text-frame tabular">{minutes(since, now) < 1 ? t("On air") : t("On air, {time}", { time: howLong(since, now, t) })}</p>
            {own && (
              <>
                <BarButton icon={<AppWindow className={icon} aria-hidden />} onClick={() => showPictureWindow() || ask("blocked")}>
                  <span className="max-xl:hidden">{t("Show the picture window")}</span>
                  <span className="xl:hidden">{t("Show the picture")}</span>
                </BarButton>
                <BarButton icon={<Maximize className={icon} aria-hidden />} cap="F" onClick={fullScreenPicture}>
                  {t("Full screen")}
                </BarButton>
              </>
            )}
            <BarButton main icon={<Square className="size-4 shrink-0" strokeWidth={2.6} aria-hidden />} onClick={() => ask("end")}>
              {t("End broadcast")}
            </BarButton>
          </>
        )}
      </div>
    </header>
  );
}

function Strip({ children, action, onAction, bad = false }: { children: React.ReactNode; action?: string; onAction?: () => void; bad?: boolean }) {
  return (
    <div role="status" className={cn("flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1.5 border-b px-6 py-1.5 text-[15px] leading-5 font-semibold text-ink max-lg:pr-[max(14px,env(safe-area-inset-right))] max-lg:pl-[max(14px,env(safe-area-inset-left))]", bad ? "border-nogo bg-[color-mix(in_srgb,var(--color-nogo)_14%,var(--color-surface-1))]" : "border-caution bg-[color-mix(in_srgb,var(--color-caution)_20%,var(--color-surface-1))]")}>
      <p className="min-w-0 flex-1">{children}</p>
      {action && (
        <button type="button" onClick={onAction} className="min-h-9 shrink-0 rounded-[var(--radius-control)] border border-line-strong bg-surface-1 px-3.5 text-[14.5px] font-semibold text-ink hover:bg-surface-2 pointer-coarse:min-h-11">
          {action}
        </button>
      )}
    </div>
  );
}

/** What someone on air has to know at once: viewers see an old picture, or none. */
export function DeskWarnings() {
  const t = useT();
  const ask = useDeskUi((s) => s.ask);
  const { since, held, heldSince, heldReplay } = useAirStore();
  const state = usePicture((s) => s.state);
  const now = useNow(15_000);
  const archived = useAppStore((s) => s.archiveAt != null);
  if (since == null) return null;
  const old = heldOldStorm({ held, heldReplay, archived });
  const watched = isThere(state) || state === "opening";
  const show = () => void (showPictureWindow() || ask("blocked"));
  return (
    <>
      {state === "lost" && canOpenPicture() && (
        <Strip bad action={t("Open it again")} onAction={show}>
          {t("The picture's window is closed. Viewers see nothing new.")}
        </Strip>
      )}
      {state === "covered" && (
        <Strip action={t("Show the picture window")} onAction={show}>
          {t("The picture's window is minimized or covered. Viewers may see it standing still.")}
        </Strip>
      )}
      {held && watched && (
        <Strip action={t("Let it go on")} onAction={toggleHeld}>
          {minutes(heldSince ?? now, now) < 1 ? t("Picture held. Viewers don't see new radar or warnings.") : t("Picture held for {time}. Viewers don't see new radar or warnings.", { time: howLong(heldSince ?? now, now, t) })}
        </Strip>
      )}
      {old === "held" && watched && <Strip>{t("Viewers still see the old storm. Let the picture go on to show the radar of now.")}</Strip>}
      {(old === "on" || old === "next") && (
        <Strip action={t("Back to live")} onAction={() => useAppStore.getState().setArchiveAt(null)}>
          {old === "on" ? t("An old storm is on air. New warnings don't show.") : t("Viewers see the held picture. An old storm comes on air when you let it go on.")}
        </Strip>
      )}
    </>
  );
}
