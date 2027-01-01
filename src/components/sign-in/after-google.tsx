"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { getJson } from "@/lib/api/http";
import { useT } from "@/lib/i18n/use-t";
import { rememberWay } from "@/lib/sign-in-way";
import { goToGoogle } from "../community/google";
import Link from "../ui/link";
import { FOOT, goStep, LEAD, LINK, PasswordField, post, Refusal, SignInForm, TextField, TITLE, useSignedIn, type In } from "./form";

interface Pending {
  email: string;
  /** An account here has that address already. */
  known: boolean;
  next: string;
}

/** Back from Google for the first time: a name for the new account, or the password of the one that has this address. */
export function AfterGoogle({ byCode }: { /** Asks for a sign-in code for an address, where the server can send one. */ byCode?: (email: string) => void }) {
  const t = useT();
  const signedIn = useSignedIn();
  const [who, setWho] = useState<Pending | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const stop = new AbortController();
    getJson<{ pending: Pending | null }>("/api/auth/google/pending", { signal: stop.signal }).then(
      ({ pending }) => (pending ? setWho(pending) : goStep("late")),
      () => !stop.signal.aborted && setFailed(true),
    );
    return () => stop.abort();
  }, []);

  if (failed)
    return (
      <>
        <h1 className={TITLE}>{t("Sign in")}</h1>
        <p role="alert" className={LEAD}>
          {t("Something went wrong. Try again.")}
        </p>
        <p className={FOOT}>
          <button type="button" onClick={() => window.location.reload()} className={LINK}>
            {t("Try again")}
          </button>
        </p>
      </>
    );
  if (!who)
    return (
      <p role="status" className="flex items-center gap-2 py-2 text-[0.9375rem] text-ink-2">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t("Coming back from Google…")}
      </p>
    );

  const done = (mine: In & { next?: string }) => {
    rememberWay("google");
    return signedIn(mine.next ?? who.next, mine);
  };
  const another = (
    <p className={FOOT}>
      <button
        type="button"
        className={LINK}
        onClick={() =>
          void fetch("/api/auth/google/pending", { method: "DELETE" })
            .then(() => goToGoogle({ why: "in", next: who.next }))
            .catch(() => undefined)
            .then((went) => goStep(went?.waits ? "app" : null))
        }
      >
        {t("Use a different Google account")}
      </button>
    </p>
  );
  if (who.known)
    return (
      <>
        <h1 className={TITLE}>{t("This email has an account already")}</h1>
        <p className={LEAD}>
          {t("Somebody made an account with {email} before. If it was you, enter its password once, and from then on Google opens it. If you don't know it, set a new one by email.", { email: who.email })}
        </p>
        <SignInForm key="join" go={t("Join and sign in")} send={async ({ password }) => done(await post("/api/auth/google/join", { password }))}>
          {(wrong) => (
            <PasswordField
              first
              name="password"
              label={t("Password of that account")}
              wrong={wrong}
              required
              autoComplete="current-password"
              beside={
                <Link href="/forgot-password" className="text-sm font-semibold text-accent hover:underline pointer-coarse:-my-3 pointer-coarse:py-3">
                  {t("Set a new one")}
                </Link>
              }
            />
          )}
        </SignInForm>
        {byCode && (
          <p className="mt-3 text-center text-sm leading-5">
            <button type="button" className={LINK} onClick={() => byCode(who.email)}>
              {t("Email me a sign-in code instead")}
            </button>
          </p>
        )}
        {another}
      </>
    );
  return (
    <>
      <h1 className={TITLE}>{t("Choose your username")}</h1>
      <p className={LEAD}>{t("Google confirmed {email}. We got that address from Google, not your name or photo.", { email: who.email })}</p>
      <SignInForm
        key="name"
        go={t("Create account")}
        send={async ({ username }) =>
          done(
            await post<In & { next?: string }>("/api/auth/google/finish", { username }).catch((err: Error) => {
              // Somebody made an account with that address in the meantime.
              if (err instanceof Refusal && err.wrong.known) setWho({ ...who, known: true });
              throw err;
            }),
          )
        }
      >
        {(wrong) => <TextField first name="username" label={t("Username")} hint={t("This is the name others see on your reports.")} wrong={wrong} required maxLength={24} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />}
      </SignInForm>
      {another}
    </>
  );
}
