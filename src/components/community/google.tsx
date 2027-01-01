"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { getJson } from "@/lib/api/http";
import type { Translator } from "@/lib/i18n/core";
import { currentLang, useT } from "@/lib/i18n/use-t";
import { desktopBridge } from "@/lib/native/desktop";
import { isNativeApp } from "@/lib/platform";
import { cn } from "@/lib/utils";

/** Google lets nobody sign in inside an app's own window: from there it opens in the device's browser, which then shows six digits for the app. */
export const inOurApp = () => !!desktopBridge() || isNativeApp();

/** Goes to Google. Returns only when that didn't work, with what the server says, or in our apps (`waits`), where the browser opens beside them. */
export async function goToGoogle(body: { why: "in" | "join" | "again"; next: string; password?: string }): Promise<{ error: string; again?: boolean; waits?: boolean }> {
  const app = body.why === "in" && inOurApp();
  const res = await fetch("/api/auth/google", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, ...(app && { app }), lang: currentLang() }) });
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string; again?: boolean };
  if (!res.ok || !data.url) return { error: data.error ?? "Something went wrong. Try again.", again: data.again };
  window.location.assign(data.url);
  // The app's window stays where it is: it gives other sites' addresses to the browser, and needs a moment for it.
  if (app) return new Promise((done) => setTimeout(() => done({ error: "", waits: true }), 300));
  return new Promise(() => {}); // the page is on its way out
}

export interface ServerWays {
  google: boolean;
  /** Six digits by mail. */
  code: boolean;
  /** The address a face, finger or PIN works at. */
  passkeys: string | null;
}
/** Which ways of signing in this server has. Undefined until it says so. */
export function useServerWays(): ServerWays | undefined {
  const [has, setHas] = useState<ServerWays>();
  useEffect(() => {
    const stop = new AbortController();
    getJson<ServerWays>("/api/auth/ways", { signal: stop.signal }).then(setHas, () => !stop.signal.aborted && setHas({ google: false, code: false, passkeys: null }));
    return () => stop.abort();
  }, []);
  return has;
}

/** What came of the way to Google and back (api/auth/google/callback). */
export function googleWord(t: Translator, word: string): string | null {
  switch (word) {
    case "cancelled":
      return t("You stopped at Google. Nothing was changed.");
    case "late":
      return t("That took too long, or it was started in another tab. Try again.");
    case "google":
      return t("Google didn't answer as it should. Try again in a moment.");
    case "setup":
      return t("Signing in with Google doesn't work on this server at the moment.");
    case "unconfirmed":
      return t("Google hasn't confirmed that account's email address, so it can't be used here.");
    case "taken":
      return t("That Google account already opens another account here.");
    case "other":
      return t("That isn't the Google account that opens this one.");
    case "paused":
      return t("This Google account can't sign in here yet. Sign in with a code by email, and we'll ask if it's yours.");
    case "busy":
      return t("Too many tries from this connection. Try again in a few minutes.");
    default:
      return null;
  }
}

/** By Google's rules for its button: their G, their letters, white with a gray edge, on light and dark alike. */
export function GoogleButton({ busy, className, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  const t = useT();
  return (
    <button
      type="button"
      disabled={busy}
      className={cn(
        "inline-flex min-h-10 items-center justify-center gap-2.5 rounded-[var(--radius-control)] border border-[#747775] bg-white px-3 py-1.5 [font-family:'Google_Sans_Button',var(--font-sans)] text-[0.9375rem] leading-5 font-medium text-[#1f1f1f] transition-colors hover:bg-[#f2f2f2] disabled:pointer-events-none pointer-coarse:min-h-11",
        className,
      )}
      {...rest}
    >
      <style href="google-button" precedence="low">{`@font-face{font-family:"Google Sans Button";src:url(/fonts/google/google-sans-500-button.woff2) format("woff2");font-weight:500;font-display:swap}`}</style>
      {busy ? (
        <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden />
      ) : (
        <svg viewBox="0 0 48 48" className="size-5 shrink-0" aria-hidden>
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
      )}
      {t("Continue with Google")}
    </button>
  );
}
