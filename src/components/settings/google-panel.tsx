"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { Field, INPUT } from "../community/field";
import { GoogleButton, googleWord, goToGoogle, inOurApp, useHasGoogle } from "../community/google";
import { errorText } from "../community/moderation";
import { Button } from "../ui/button";
import { Section } from "../ui/section";

export interface Ways {
  password: boolean;
  google: { email: string; since: number } | null;
  /** Both wait for an answer (sign-in/code.tsx). */
  paused: boolean;
}

const HERE = "/settings#account";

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

/** An account without a password shows that it's them by signing in with Google once more. */
export function AgainWithGoogle() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (inOurApp()) return <p className="note">{t("Signing in with Google works in your browser, not in the app yet.")}</p>;
  return (
    <div className="space-y-2">
      <GoogleButton
        busy={busy}
        onClick={() => {
          setBusy(true);
          void goToGoogle({ why: "again", next: HERE })
            .catch(() => ({ error: "Something went wrong. Try again." }))
            .then((no) => (setError(no.error), setBusy(false)));
        }}
      />
      {error && (
        <p role="alert" className="note">
          {errorText(t, error)}
        </p>
      )}
    </div>
  );
}

async function leaveGoogle(password: string) {
  const res = await fetch("/api/auth/google", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Try again.");
}

const useJoined = (google: Ways["google"]) => {
  const t = useT();
  return google && t("{email}, added on {date}", { email: google.email, date: new Intl.DateTimeFormat(t.locale, { dateStyle: "medium" }).format(google.since) });
};

/**
 * Right after the password was changed: Google still opens the account, and whoever knew the old password may have joined
 * their own. `password`: the new one, typed a moment ago.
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
  const has = useHasGoogle();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [app] = useState(inOurApp);
  const joined = useJoined(ways.google);
  if (!ways.google && !has) return null;
  const said = word === "joined" ? (ways.google ? t("Google opens this account from now on.") : null) : word === "again" ? t("Thank you. You can go on now.") : word && googleWord(t, word);

  const leave = async (password: string) => {
    setError(null);
    setBusy(true);
    try {
      await leaveGoogle(password);
      await qc.invalidateQueries({ queryKey: ["account"] });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={t("Sign in with Google")} subtitle={joined ?? undefined}>
      <div className="space-y-3">
        {ways.google ? (
          <>
            {ways.password ? (
              <form
                key="leave"
                className="space-y-3"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  void leave(String(new FormData(e.currentTarget).get("password") ?? ""));
                }}
              >
                <Field id={`${uid}-leave`} label={t("Current password")}>
                  <input id={`${uid}-leave`} name="password" type="password" required autoComplete="current-password" className={INPUT} />
                </Field>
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
          <p className="note">{t("Signing in with Google works in your browser, not in the app yet.")}</p>
        ) : (
          <form
            className="space-y-3"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const password = String(new FormData(e.currentTarget).get("password") ?? "");
              setError(null);
              setBusy(true);
              void goToGoogle({ why: "join", next: HERE, password })
                .catch(() => ({ error: "Something went wrong. Try again." }))
                .then((no) => (setError(no.error), setBusy(false)));
            }}
          >
            <p className="note">{t("Then you can sign in here with Google or with your password. We get your Google account's email address and number, nothing else.")}</p>
            <Field id={`${uid}-pw`} label={t("Current password")}>
              <input id={`${uid}-pw`} name="password" type="password" required autoComplete="current-password" className={INPUT} />
            </Field>
            <GoogleButton type="submit" busy={busy} />
          </form>
        )}
        {error && (
          <p role="alert" className="rounded-[var(--radius-control)] border border-nogo/30 bg-nogo/10 px-3 py-2 note">
            {errorText(t, error)}
          </p>
        )}
        {said && (
          <p role="status" className="note">
            {said}
          </p>
        )}
      </div>
    </Section>
  );
}
