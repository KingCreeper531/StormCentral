"use client";

import { Megaphone, Search, Settings } from "lucide-react";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/i18n/use-t";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import Link from "../ui/link";
import { fitName } from "./fit";
import { useLinkAhead } from "./mode-parts";
import { useFrameEdges, usePhoneBarTone } from "./frame-tone";
import { PlaceHeader, useTopPlace } from "./place-header";
import { UserMenu } from "./user-menu";

const ICON_BUTTON = "grid size-11 shrink-0 place-items-center rounded-lg";

/**
 * The fixed top bar (`--topbar-h`), in the frame's colours.
 * - Phones: logo, place and search, report, settings, account. It takes the
 *   sky's colours while the page asks for them (useFrameTone).
 * - From 768 px: the slim place bar, to the right of the rail. With `ownPlace`
 *   the page draws its own <PlaceHeader>, and all that is left here is the
 *   strip behind the Android app's clock (nothing at all elsewhere).
 */
export function TopBar({ ownPlace = false, line = true }: { ownPlace?: boolean; /** The rule under the phone bar; not above a page that goes on in the frame's colours. */ line?: boolean }) {
  const t = useT();
  const placeName = useTopPlace().name;
  const sky = usePhoneBarTone() === "sky";
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const setComposerOpen = useAppStore((s) => s.setComposerOpen);
  const onSettings = usePathname().startsWith("/settings");
  useFrameEdges();

  return (
    <header
      data-chrome
      data-own-place={ownPlace ? "" : undefined}
      className={cn(
        "fixed top-0 right-0 left-[var(--rail-w)] z-40 h-[var(--topbar-h)] pt-[env(safe-area-inset-top)]",
        sky ? "on-sky md:on-frame" : "on-frame",
        line && !sky && "max-md:border-b max-md:border-line",
        !ownPlace && "md:border-b md:border-line",
      )}
    >
      <div className="flex h-full items-center pr-[max(4px,env(safe-area-inset-right))] pl-[max(14px,env(safe-area-inset-left))] [--focus-offset:-3px] md:hidden">
        <Link href="/" aria-label={t("Storm Central home")} className="-ml-2 grid h-11 w-[46px] shrink-0 place-items-center rounded-lg">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" width={30} height={30} className="size-[30px]" />
        </Link>
        <button
          type="button"
          data-place-search
          onClick={() => setPaletteOpen(true)}
          aria-label={t("Location: {name}. Search places", { name: placeName })}
          className="@container flex h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-0.5 [--focus-offset:1px] text-left leading-[1.2] font-[650] tracking-[-0.01em]"
        >
          {/* In large letters it hangs out of the bar, over a warning: a tap there is meant for that. */}
          <span data-place-name="bar" className="pointer-events-none line-clamp-2 min-w-0" style={{ fontSize: fitName(placeName, "18.5px", "5vw", "25px") }}>
            {placeName}
          </span>
          <Search className="size-[17px] shrink-0 text-ink-2" aria-hidden />
        </button>
        {COMMUNITY_ENABLED && (
          <button type="button" onClick={() => setComposerOpen(true)} aria-label={t("Report weather")} title={t("Report weather")} className={ICON_BUTTON}>
            <Megaphone className="size-[21px]" strokeWidth={1.75} aria-hidden />
          </button>
        )}
        <Link
          href="/settings"
          prefetch={useLinkAhead()}
          aria-label={t("Settings")}
          title={t("Settings")}
          aria-current={onSettings ? "page" : undefined}
          className={cn(ICON_BUTTON, onSettings && "bg-surface-3 text-accent")}
        >
          <Settings className="size-[21px]" strokeWidth={1.75} aria-hidden />
        </Link>
        <UserMenu placement="bar" />
      </div>
      {!ownPlace && <PlaceHeader className="h-full pr-[max(20px,env(safe-area-inset-right))]" />}
    </header>
  );
}
