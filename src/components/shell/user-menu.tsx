"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Bell, CircleUserRound, CloudHail, Ellipsis, LogIn, LogOut, Newspaper, User, UserPlus, Users } from "lucide-react";
import Link from "@/components/ui/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { qk, useSession } from "@/hooks/queries";
import { useT } from "@/lib/i18n/use-t";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { Avatar } from "../ui/misc";
import { RailLabel, railItem } from "./rail-item";
import { UnitsToggle } from "./units-toggle";

const ITEM =
  "flex h-9 w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 text-left text-[0.8125rem] text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink focus-visible:bg-surface-2 pointer-coarse:h-11";

const DIVIDER = "my-1 border-t border-line";

/**
 * The account, and everything that isn't in the bar beside it: sign in or
 * create an account, the profile, the spotter network, news, storm history,
 * alerts and places, and the units where there is no switch of their own.
 * - `bar`: an icon at the right end of the phone top bar; opens downwards.
 * - `rail`: the last row of the rail ("Sign in", or the avatar); opens beside
 *   the rail from its bottom edge, scrolling if the window is shorter than it.
 * The menu is a disclosure panel (links plus a units radio group), not role="menu".
 * Without the server (the Android app's bundled build) there is no account in
 * it, so the rail calls it "More".
 */
export function UserMenu({ placement }: { placement: "bar" | "rail" }) {
  const rail = placement === "rail";
  const t = useT();
  const { data: user, isLoading } = useSession();
  const qc = useQueryClient();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  // Close on an outside press (works for touch, unlike mouseleave) and on Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (isLoading)
    return (
      <span aria-hidden className={rail ? railItem() : "grid size-11 shrink-0 place-items-center"}>
        <span className={cn("rounded-full bg-surface-3", rail ? "size-6" : "size-7")} />
      </span>
    );

  const onLogin = pathname.startsWith("/login");
  const onRegister = pathname.startsWith("/register");
  // Return to the current page after signing in (auth pages keep their own `next`).
  const next = onLogin || onRegister ? "" : `?next=${encodeURIComponent(pathname)}`;
  const close = () => setOpen(false);

  const signOut = async () => {
    const ok = await fetch("/api/auth/logout", { method: "POST" }).then(
      (r) => r.ok,
      () => false,
    );
    // Still signed in on the server: saying otherwise would leave the account open on a shared computer.
    if (!ok) return setSignOutFailed(true);
    qc.setQueryData(qk.session, null);
    // Members-only map layers go with the session.
    void qc.resetQueries({ queryKey: qk.chasers });
    void qc.resetQueries({ queryKey: qk.spotterWarnings });
    void qc.invalidateQueries({ queryKey: ["posts"] });
    setSignOutFailed(false);
    setOpen(false);
  };

  // Up/down arrows move between the panel's controls, before the units switch sees them: there they'd pick the other
  // units on the way past (left/right do that). The switch is one stop, as for Tab.
  const onPanelKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    e.stopPropagation();
    // Not the units switch where the rail has it: it's hidden, and can't take the focus.
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('a[href], button:not([disabled]):not([tabindex="-1"])')).filter((el) => el.getClientRects().length > 0);
    const i = items.indexOf(document.activeElement as HTMLElement);
    const nextIndex = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[nextIndex]?.focus();
  };

  // Phones have no other units switch; the rail drops its own when it loses its labels.
  const units = (
    <div className={cn(rail && "hidden rail-short:block")}>
      <div className={DIVIDER} />
      <div className="flex items-center justify-between gap-3 py-1 pr-1 pl-2.5">
        <span className="text-[0.8125rem] text-ink-2">{t("Units")}</span>
        <UnitsToggle />
      </div>
    </div>
  );

  const spotterLink = (
    <Link href="/community" onClick={close} aria-current={pathname.startsWith("/community") ? "page" : undefined} className={ITEM}>
      <Users className="size-4 shrink-0" aria-hidden /> {t("Spotter network")}
    </Link>
  );

  const newsLink = (
    <Link href="/news" onClick={close} aria-current={pathname.startsWith("/news") ? "page" : undefined} className={ITEM}>
      <Newspaper className="size-4 shrink-0" aria-hidden /> {t("Weather news")}
    </Link>
  );

  const historyLink = (
    <Link href="/history" onClick={close} aria-current={pathname.startsWith("/history") ? "page" : undefined} className={ITEM}>
      <CloudHail className="size-4 shrink-0" aria-hidden /> {t("Storm history")}
    </Link>
  );

  const alertsLink = (
    <Link href="/alerts" onClick={close} aria-current={pathname.startsWith("/alerts") ? "page" : undefined} className={ITEM}>
      <Bell className="size-4 shrink-0" aria-hidden /> {t("Alerts and places")}
    </Link>
  );

  const offersSignIn = COMMUNITY_ENABLED && !user && !onLogin && !onRegister;
  const railLabel = !COMMUNITY_ENABLED ? t("More") : offersSignIn ? t("Sign in") : t("Account");
  // What the row shows is part of its name, so voice control finds it by what it says.
  const name = user ? t("Account menu") : !rail ? t("Account") : offersSignIn ? `${t("Account")}: ${railLabel}` : railLabel;
  const Icon = rail && !COMMUNITY_ENABLED ? Ellipsis : CircleUserRound;

  return (
    <div ref={rootRef} className={cn("relative shrink-0", rail && "w-full")}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={name}
        title={rail ? railLabel : undefined}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={rail ? cn(railItem(), open && "bg-surface-3 text-ink") : cn("grid size-11 place-items-center rounded-lg", open && "bg-surface-3")}
      >
        {user ? (
          <Avatar name={user.displayName} hue={user.avatarHue} src={user.avatarUrl} size={rail ? 22 : 28} />
        ) : (
          <Icon className={cn("shrink-0", rail ? "size-5" : "size-[22px]")} strokeWidth={1.75} aria-hidden />
        )}
        {rail && <RailLabel>{railLabel}</RailLabel>}
      </button>

      {open && (
        <div
          id={panelId}
          onKeyDownCapture={onPanelKey}
          className={cn(
            "on-frame-2 z-50 w-60 overflow-y-auto overscroll-contain rounded-[var(--radius-panel)] border border-line-strong p-1 text-left shadow-xl [--focus-offset:-2px]",
            rail
              ? "fixed bottom-[max(8px,env(safe-area-inset-bottom))] left-[calc(var(--rail-w)_+_8px)] max-h-[calc(100dvh_-_max(8px,env(safe-area-inset-top))_-_max(8px,env(safe-area-inset-bottom)))]"
              : "absolute top-full right-1 mt-1 max-h-[calc(100dvh_-_var(--topbar-h)_-_var(--tabbar-h)_-_12px)]",
          )}
        >
          {user ? (
            <>
              <div className="mb-1 border-b border-line px-2.5 pt-1.5 pb-2">
                <p className="truncate text-[0.8125rem] font-medium text-ink">{user.displayName}</p>
                <p className="truncate text-xs text-ink-3">@{user.username}</p>
              </div>
              <Link href={`/u/${user.username}`} onClick={close} className={ITEM}>
                <User className="size-4 shrink-0" aria-hidden /> {t("Profile")}
              </Link>
              {spotterLink}
              {newsLink}
              {historyLink}
              {alertsLink}
              {units}
              <div className={DIVIDER} />
              <button type="button" onClick={signOut} className={ITEM}>
                <LogOut className="size-4 shrink-0" aria-hidden /> {t("Sign out")}
              </button>
              {signOutFailed && (
                <p role="alert" className="px-2.5 pb-1.5 text-xs text-nogo">
                  {t("Couldn't sign out. Check your connection and try again.")}
                </p>
              )}
            </>
          ) : (
            <>
              {COMMUNITY_ENABLED && !onLogin && (
                <Link href={`/login${next}`} onClick={close} className={ITEM}>
                  <LogIn className="size-4 shrink-0" aria-hidden /> {t("Sign in")}
                </Link>
              )}
              {COMMUNITY_ENABLED && !onRegister && (
                <Link href={`/register${next}`} onClick={close} className={ITEM}>
                  <UserPlus className="size-4 shrink-0" aria-hidden /> {t("Create account")}
                </Link>
              )}
              {COMMUNITY_ENABLED && spotterLink}
              {newsLink}
              {historyLink}
              {alertsLink}
              {units}
            </>
          )}
        </div>
      )}
    </div>
  );
}
