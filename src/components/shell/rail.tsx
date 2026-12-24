"use client";

import { Megaphone, Newspaper, Settings, Users } from "lucide-react";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/i18n/use-t";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { visibleModes } from "@/modes/registry";
import { useAppStore } from "@/store/app-store";
import { NavLink } from "../ui/nav-link";
import { fitLabel } from "./fit";
import { ModeSwitcher } from "./mode-switcher";
import { RailLabel, railItem } from "./rail-item";
import { RailUnits } from "./units-toggle";
import { UserMenu } from "./user-menu";

/**
 * The menu from 768 px: a fixed column on the left (`--rail-w`), in the
 * frame's colours. Modes, then the spotter network and news; at the bottom
 * reporting, units, settings and the account. On short windows it gives things
 * up one by one (the rail-* variants in globals.css); whatever goes is in the
 * account menu, and the modes scroll when nothing else is left to give.
 * It is always mounted, hidden on phones: the mode shortcuts live in it.
 */
export function Rail() {
  const t = useT();
  const pathname = usePathname();
  const setComposerOpen = useAppStore((s) => s.setComposerOpen);
  const modes = visibleModes(useAppStore((s) => s.professional));
  const onCommunity = pathname.startsWith("/community");
  const onNews = pathname.startsWith("/news");
  const onSettings = pathname.startsWith("/settings");

  return (
    <header
      data-chrome
      data-rail={modes.length}
      className="on-frame fixed inset-y-0 left-0 z-[45] hidden w-[var(--rail-w)] border-r border-line pl-[env(safe-area-inset-left)] [--focus-offset:-2px] md:flex"
    >
      {/* The variants look for [data-rail] above them, so they start here. */}
      <div className="flex min-w-0 flex-1 flex-col items-center overflow-y-auto overscroll-contain px-[5px] pt-[max(14px,env(safe-area-inset-top))] pb-[max(10px,env(safe-area-inset-bottom))] [scrollbar-width:none] rail-short:pt-[max(6px,env(safe-area-inset-top))] rail-short:pb-[max(6px,env(safe-area-inset-bottom))]">
        <NavLink
          href="/"
          aria-label={t("Storm Central home")}
          title="Storm Central"
          className="mb-3.5 flex w-full shrink-0 flex-col items-center gap-[7px] justify-center rounded-lg pointer-coarse:min-h-11 pointer-coarse:min-w-11 rail-tight:mb-2 rail-short:mb-1.5 rail-tiny:hidden"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" width={38} height={38} className="size-[38px]" />
          <span className="@container w-full text-center leading-[1.2] font-[650] rail-tight:hidden">
            <span className="block" style={{ fontSize: fitLabel("Central", "12.5px") }}>
              Storm
              <br />
              Central
            </span>
          </span>
        </NavLink>

        <div className="w-full min-h-11 overflow-y-auto overscroll-contain [scrollbar-width:none]">
          <ModeSwitcher />
          <div className="rail-fold:hidden">
            <hr className="mx-auto my-2 w-11 border-line" />
            {COMMUNITY_ENABLED && (
              <NavLink href="/community" title={t("Spotter network")} aria-current={onCommunity ? "page" : undefined} className={railItem(onCommunity)}>
                <Users className={cn("size-5 shrink-0", onCommunity && "text-accent")} strokeWidth={1.75} aria-hidden />
                <RailLabel>{t("Spotters")}</RailLabel>
              </NavLink>
            )}
            <NavLink href="/news" title={t("Weather news")} aria-current={onNews ? "page" : undefined} className={railItem(onNews)}>
              <Newspaper className={cn("size-5 shrink-0", onNews && "text-accent")} strokeWidth={1.75} aria-hidden />
              <RailLabel>{t("News")}</RailLabel>
            </NavLink>
          </div>
        </div>

        <div className="min-h-2 flex-1 rail-short:min-h-1" />

        {COMMUNITY_ENABLED && (
          <button type="button" onClick={() => setComposerOpen(true)} aria-label={t("Report weather")} title={t("Report weather")} className={railItem()}>
            <Megaphone className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
            <RailLabel>{t("Report")}</RailLabel>
          </button>
        )}
        <RailUnits className="mt-1 mb-1.5 rail-short:hidden" />
        <NavLink href="/settings" title={t("Settings")} aria-current={onSettings ? "page" : undefined} className={railItem(onSettings)}>
          <Settings className={cn("size-5 shrink-0", onSettings && "text-accent")} strokeWidth={1.75} aria-hidden />
          <RailLabel>{t("Settings")}</RailLabel>
        </NavLink>
        <UserMenu placement="rail" />
      </div>
    </header>
  );
}
