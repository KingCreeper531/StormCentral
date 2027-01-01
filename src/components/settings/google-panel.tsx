"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { currentLang, useT } from "@/lib/i18n/use-t";
import { Field, INPUT } from "../community/field";
import { GoogleButton, googleWord, goToGoogle, inOurApp, useServerWays } from "../community/google";
import { errorText } from "../community/moderation";
import { Button } from "../ui/button";
import { Section } from "../ui/section";
import { Again } from "./again";

export interface Ways {
  password: boolean;
  google: { email: string; since: number } | null;
  /** Devices that open it with a face, finger or PIN; times in epoch ms. */
  passkeys: { id: string; name: string; since: number; used: number }[];
  /** All wait for an answer (sign-in/code.tsx). */
  paused: boolean;
}

export const HERE = "/settings#account";

/** What came of a way to Google, said once: a reload doesn't say it again. */
function useWord(): string | null {
  const [word] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("google")));
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("google")) return;
    url.searchParams.delete("google");
    history.replaceState(history.state, "", url);
  }, []);
  return word;
}

async function leaveGoogle(password?: string) {
  const res = await fetch("/api/auth/google", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password, lang: currentLang() }) });
  const data = (await res.json().catch(() => ({}))) as { error?: string; again?: boolean };
  if (!res.ok) throw Object.assign(new Error(data.error ?? "Something went wrong. Try again."), { again: data.again });
}

const useJoined = (google: Ways["google"]) => {
  const t = useT();
  return google && t("{email}, added on {date}", { email: google.email, date: new Intl.DateTimeFormat(t.locale, { dateStyle: "medium" }).format(google.since) });
};

/**
 * Right after the password was changed: Google still opens the account, and its owner may
 * want to check that it's theirs. `password`: the new one, typed a moment ago.
 */
export function StillOpens({ google, password }: { google: NonNullable<Ways["google"]>; password: string }) {
  const t = useT();
  const qc = useQueryClient();
  const joined = useJoined(google);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div role="status" className="space-y-2 rounded-[var(--radius-control)] border border-line bg-surface-2 p-3">
      <p className="text-sm text-ink-2 [overflow-wrap:anywhere]">
        {t("This Google account can still sign in here: {who}. If it isn't yours, remove it.", { who: joined! })} {t("Everybody signed in on another device is signed out.")}
      </p>
      <Button
        size="sm"
        disabled={busy}
        onClick={() => {
          setError(null);
          setBusy(true);
          void leaveGoogle(password)
            .then(() => qc.invalidateQueries({ queryKey: ["account"] }))
            .catch((err: Error) => setError(err.message))
            .finally(() => setBusy(false));
        }}
      >
        {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {t("Remove")}
      </Button>
      {error && (
        <p role="alert" className="note">
          {errorText(t, error)}
        </p>
      )}
    </div>
  );
}

/** Settings → Account: whether Google opens this account too. */
export function GooglePanel({ ways }: { ways: Ways }) {
  const t = useT();
  const uid = useId();
  const qc = useQueryClient();
  const word = useWord();
  const has = useServerWays()?.google;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const [app] = useState(inOurApp);
  const joined = useJoined(ways.google);
  if (!ways.google && !has) return null;
  const said = word === "joined" ? (ways.google ? t("Google opens this account from now on.") : null) : word === "again" ? t("Thank you. You can go on now.") : word && googleWord(t, word);

  const leave = async (password?: string) => {
    setError(null);
    setAgain(false);
    setBusy(true);
    try {
      await leaveGoogle(password);
      await qc.invalidateQueries({ queryKey: ["account"] });
    } catch (err) {
      setError((err as Error).message);
      setAgain(!!(err as { again?: boolean }).again);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={t("Sign in with Google")} subtitle={joined ?? undefined}>
      <div className="space-y-3">
        {ways.google ? (
          <>
            {ways.password || ways.passkeys.length > 0 ? (
              <form
                key="leave"
                className="space-y-3"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  void leave(ways.password ? String(new FormData(e.currentTarget).get("password") ?? "") : undefined);
                }}
              >
                {ways.password && (
                  <Field id={`${uid}-leave`} label={t("Current password")}>
                    <input id={`${uid}-leave`} name="password" type="password" required autoComplete="current-password" className={INPUT} />
                  </Field>
                )}
                <p className="note">{t("This also signs you out on all your other devices.")}</p>
                <Button type="submit" disabled={busy}>
                  {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
                  {t("Stop using Google")}
                </Button>
              </form>
            ) : (
              <p className="note">{t("Google is the only way into this account. Set a password first if you want to stop using it.")}</p>
            )}
          </>
        ) : app ? (
          <p className="note">{t("Connect Google in your browser, in the same place in Settings. Then it signs you in here too.")}</p>
        ) : (
          <form
            className="space-y-3"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const password = ways.password ? String(new FormData(e.currentTarget).get("password") ?? "") : undefined;
              setError(null);
              setAgain(false);
              setBusy(true);
              void goToGoogle({ why: "join", next: HERE, password })
                .catch(() => ({ error: "Something went wrong. Try again.", again: false }))
                .then((no) => (setError(no.error), setAgain(!!no.again), setBusy(false)));
            }}
          >
            <p className="note">{ways.password ? t("Then you can sign in here with Google or with your password.") : t("Then you can sign in here with Google too.")} {t("We get your Google account's email address and number, nothing else.")}</p>
            {ways.password && (
              <Field id={`${uid}-pw`} label={t("Current password")}>
                <input id={`${uid}-pw`} name="password" type="password" required autoComplete="current-password" className={INPUT} />
              </Field>
            )}
            <GoogleButton type="submit" busy={busy} />
          </form>
        )}
        {error && (
          <p role="alert" className="rounded-[var(--radius-control)] border border-nogo/30 bg-nogo/10 px-3 py-2 note">
            {errorText(t, error)}
          </p>
        )}
        {again && <Again ways={ways} />}
        {said && (
          <p role="status" className="note">
            {said}
          </p>
        )}
      </div>
    </Section>
  );
}
