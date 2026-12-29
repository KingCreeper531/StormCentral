"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Bell, CloudHail, LogIn, LogOut, Newspaper, User, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import Link from "@/components/ui/link";
import { qk, type useSession } from "@/hooks/queries";
import { forgetWay } from "@/lib/sign-in-way";
import { useT } from "@/lib/i18n/use-t";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { UnitsToggle } from "./units-toggle";

const ITEM =
  "flex h-9 w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 text-left text-[0.8125rem] text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink focus-visible:bg-surface-2 pointer-coarse:h-11";

const DIVIDER = "my-1 border-t border-line";

export interface UserMenuPanelProps {
  rail: boolean;
  user: ReturnType<typeof useSession>["data"];
  pathname: string;
  close: () => void;
}

/** What the account menu has in it (user-menu.tsx). Its code comes once the page is quiet, or with the first touch. */
export function UserMenuPanel({ rail, user, pathname, close }: UserMenuPanelProps) {
  const t = useT();
  const qc = useQueryClient();
  const [signOutFailed, setSignOutFailed] = useState(false);
  const onLogin = pathname.startsWith("/login");
  const onRegister = pathname.startsWith("/register");
  // Return to the current page after signing in (auth pages keep their own `next`).
  const next = onLogin || onRegister ? "" : `?next=${encodeURIComponent(pathname)}`;

  const signOut = async () => {
    forgetWay();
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
    close();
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

  return (
    <div onKeyDownCapture={onPanelKey}>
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
  );
}
