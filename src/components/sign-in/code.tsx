"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, CircleAlert, KeyRound, Loader2, MailCheck } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { qk } from "@/hooks/queries";
import { getJson } from "@/lib/api/http";
import { useT } from "@/lib/i18n/use-t";
import { isNativeApp } from "@/lib/platform";
import { rememberWay } from "@/lib/sign-in-way";
import { errorText } from "../community/moderation";
import { Button } from "../ui/button";
import Link from "../ui/link";
import { FOOT, goStep, LEAD, LEAVING, LINK, PasswordField, post, Refusal, SignInForm, TextField, TITLE, useSignedIn, type In } from "./form";
import { useOnward } from "./device";
import { Instead } from "./instead";

/**
 * A code works for ten minutes, and as long this tab remembers who asked: a phone may throw the page away while its owner
 * reads the mail. Our app may be ended whole meanwhile, and its tab with it, so there it's kept beside it. Not in a browser:
 * somebody else may sit there next.
 */
const KEY = "stormcentral:code-for";
const LASTS_MS = 10 * 60_000;

const kept = () => (isNativeApp() ? localStorage : sessionStorage);

/** Who asked for a code that may still work. */
export function codeFor(): string | null {
  try {
    const { who, at } = JSON.parse(kept().getItem(KEY) ?? "{}") as { who?: string; at?: number };
    if (who && at && Date.now() - at < LASTS_MS) return who;
    kept().removeItem(KEY);
    return null;
  } catch {
    return null;
  }
}
export function keepWho(who: string | null) {
  try {
    if (who) kept().setItem(KEY, JSON.stringify({ who, at: Date.now() }));
    else kept().removeItem(KEY);
  } catch {
    /* site data is blocked: a page that's thrown away asks once more */
  }
}

const askCode = (identifier: string) => post("/api/auth/code", { identifier }).then(() => keepWho(identifier.trim()));

/** Signing in with six digits from a mail. `who`: typed already, so the mail goes out at once. */
export function WithCode({ step, who, next }: { step: "code" | "digits"; who: string; next: string | null }) {
  // Opened anew at the digits, without knowing whom they're for: asks once more.
  const [waiting, setWaiting] = useState(codeFor);
  /** The name was wrong: it isn't sent once more by itself. */
  const [other, setOther] = useState(false);
  if (step === "digits" && waiting)
    return (
      <Digits
        who={waiting}
        next={next}
        other={() => {
          setOther(true);
          goStep("code");
        }}
      />
    );
  return (
    <Ask
      who={step === "code" && !other ? who : ""}
      sent={(to) => {
        setWaiting(to);
        // The way back leads to where the code was asked for, not to this form, which would send one more.
        goStep("digits", true);
      }}
    />
  );
}

const never = () => () => {};
/** On the page before: back to the digits, for whoever comes from the mail and finds the app started anew. */
export function CodeWaits() {
  const t = useT();
  const waiting = useSyncExternalStore(never, codeFor, () => null);
  if (!waiting) return null;
  return (
    <p className="mt-4 text-sm leading-5">
      <button type="button" onClick={() => goStep("digits")} className={LINK}>
        {t("Enter the code from your email")}
      </button>
    </p>
  );
}

function Back() {
  const t = useT();
  return (
    <button type="button" onClick={() => goStep("password")} className="-mt-1 mb-2 flex min-h-8 items-center gap-0.5 text-sm font-semibold text-accent hover:underline pointer-coarse:min-h-11">
      <ChevronLeft className="-ml-1 size-4" aria-hidden />
      {t("Use your password")}
    </button>
  );
}

function Ask({ who, sent }: { who: string; sent: (to: string) => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    // Typed on the page before: nobody presses twice for one mail.
    if (who) {
      if (!asked.current) box.current?.querySelector("form")?.requestSubmit();
      asked.current = true;
    } else box.current?.querySelector("input")?.focus({ preventScroll: true });
  }, [who]);
  return (
    <div ref={box}>
      <Back />
      <h1 className={TITLE}>{t("Sign in with a code")}</h1>
      <p className={LEAD}>{t("We'll send six digits to your account's email address.")}</p>
      <SignInForm
        go={t("Email me a code")}
        send={async ({ identifier }) => {
          await askCode(identifier!);
          sent(identifier!.trim());
        }}
      >
        {(wrong) => <TextField name="identifier" label={t("Username or email")} wrong={wrong} defaultValue={who} required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />}
      </SignInForm>
    </div>
  );
}

function Digits({ who, next, other }: { who: string; next: string | null; other: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const onward = useOnward();
  const [again, setAgain] = useState<"no" | "busy" | "sent">("no");
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  /** How many were sent since: a new one begins with an empty field. */
  const [sent, setSent] = useState(0);
  // With large letters it may be below: then it comes into view.
  useEffect(() => box.current?.querySelector("input")?.focus(), [sent]);
  return (
    <div ref={box}>
      <Back />
      <MailCheck className="mb-3 size-6 text-ink-2" strokeWidth={1.75} aria-hidden />
      <h1 className={TITLE}>{t("Check your email")}</h1>
      <p role="status" className={LEAD}>
        {t("If there is an account for {who}, we've sent six digits to its email address. Type them here, on this page, within 10 minutes.", { who })}
      </p>
      <SignInForm
        key={sent}
        go={t("Sign in")}
        send={async ({ code }) => {
          const mine = await post<In & { next?: string; waits: boolean }>("/api/auth/code/check", { code });
          rememberWay("code");
          keepWho(null);
          if (mine.waits) {
            if (mine.user) qc.setQueryData(qk.session, mine.user);
            goStep("keep", true, mine.next);
            return LEAVING;
          }
          return onward(mine.next ?? next, mine);
        }}
      >
        {(wrong) => (
          <TextField
            name="code"
            label={t("Six digits from the email")}
            wrong={wrong}
            required
            inputMode="numeric"
            autoComplete="one-time-code"
            // Room for a space in the middle, as some mail apps copy it.
            maxLength={20}
            className="text-lg tracking-[0.2em] tabular-nums md:text-lg pointer-coarse:text-lg"
            // The last digit, a paste or the phone's own suggestion sends it.
            onChange={(e) => e.currentTarget.value.replace(/\D/g, "").length === 6 && e.currentTarget.form?.requestSubmit()}
          />
        )}
      </SignInForm>
      <p className="note mt-4">{t("Nobody from Storm Central will ever ask you for this code.")}</p>
      <p className={FOOT}>
        <button
          type="button"
          disabled={again === "busy"}
          className={LINK}
          onClick={() => {
            setError(null);
            setAgain("busy");
            askCode(who).then(
              () => (setAgain("sent"), setSent(sent + 1)),
              (err: Error) => (setError(err.message), setAgain("no")),
            );
          }}
        >
          {t("Send a new code")}
        </button>
        {again === "busy" && <Loader2 className="ml-1.5 inline size-4 animate-spin" aria-label={t("Loading")} />}
      </p>
      <p role="status" className="note mt-1 empty:hidden">
        {again === "sent" && t("If it can be sent, it's on its way. Only the newest one works.")}
      </p>
      {/* Said to everybody, whether a mail went out or not: past a limit none does, and why would say too much. */}
      <p className="mt-3 text-sm leading-5 text-ink-2">
        {t("No email after a few minutes? Look in your spam or junk folder, use your password, or set a new one by email.")}{" "}
        <Link href="/forgot-password" className={LINK}>
          {t("Reset your password")}
        </Link>
      </p>
      <p className="mt-3 text-sm leading-5">
        <button type="button" onClick={other} className={LINK}>
          {t("Use another name or email")}
        </button>
      </p>
      {error && (
        <p role="alert" className="mt-2 flex items-start gap-1.5 text-sm leading-5 text-ink">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-nogo" aria-hidden />
          {errorText(t, error)}
        </p>
      )}
    </div>
  );
}

interface Waiting {
  password: boolean;
  passkeys: string[];
  google: string | null;
}

/**
 * After the first code: the account has a password from before anybody knew whose address it is. It waits until this is
 * answered, and is asked again with the next code or in Settings.
 */
export function KeepOld({ next }: { next: string | null }) {
  const t = useT();
  const signedIn = useSignedIn();
  const [waits, setWaits] = useState<Waiting | null>(null);
  const [failed, setFailed] = useState(false);
  const [fresh, setFresh] = useState(false);
  const [round, setRound] = useState(0);
  const on = useRef(() => {});
  useEffect(() => {
    on.current = () => signedIn(next, {});
  });
  useEffect(() => {
    const stop = new AbortController();
    getJson<{ waits: Waiting | null }>("/api/auth/code/keep", { signal: stop.signal }).then(
      (r) => (r.waits ? setWaits(r.waits) : on.current()),
      () => !stop.signal.aborted && setFailed(true),
    );
    return () => stop.abort();
  }, [round]);

  if (failed)
    return (
      <>
        <h1 className={TITLE}>{t("You're signed in")}</h1>
        <p role="alert" className={LEAD}>
          {t("Something went wrong. Try again.")}
        </p>
        <p className={FOOT}>
          <button type="button" onClick={() => (setFailed(false), setRound(round + 1))} className={LINK}>
            {t("Try again")}
          </button>
        </p>
      </>
    );
  if (!waits)
    return (
      <p role="status" className="flex items-center gap-2 py-2 text-[0.9375rem] text-ink-2">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t("Loading")}
      </p>
    );
  /** Answered in another tab meanwhile: there's nothing left to ask. */
  const answer = (body: object) =>
    post("/api/auth/code/keep", body).catch((err: Error) => {
      if (!(err instanceof Refusal && err.wrong.over)) throw err;
    });
  if (fresh)
    return (
      <Instead key="new" title={t("Choose a new password")} Icon={KeyRound}>
        {waits.password && <p className={LEAD}>{waits.google ? t("The old one stops working, and {who} won't be able to open the account any more.", { who: waits.google }) : t("The old one stops working.")}</p>}
        {!waits.password && waits.google && <p className={LEAD}>{t("{who} won't be able to open the account any more.", { who: waits.google })}</p>}
        {waits.passkeys.length > 0 && <p className={LEAD}>{t("These won't open the account any more: {devices}.", { devices: waits.passkeys.join("; ") })}</p>}
        <SignInForm go={t("Save new password")} send={async ({ password }) => (await answer({ password }), signedIn(next, {}))}>
          {(wrong) => <PasswordField name="password" label={t("New password")} hint={t("At least 10 characters.")} wrong={wrong} required autoComplete="new-password" />}
        </SignInForm>
        <p className={FOOT}>
          <button type="button" onClick={() => setFresh(false)} className={LINK}>
            {t("Back")}
          </button>
        </p>
      </Instead>
    );
  return (
    <Instead key="ask" title={waits.password ? t("Did you choose this account's password?") : t("Did you make this account?")} Icon={KeyRound}>
      <p className={LEAD}>{waits.password ? t("You're signed in. The password was set before we knew that this email address is yours, so we ask once.") : t("You're signed in. We ask once, because this is the first time we know that this email address is yours.")}</p>
      {waits.passkeys.length > 0 && <p className={LEAD}>{waits.password
            ? t("These can open it too: {devices}. If you don't know one, or have lost it, set a new password: that removes them all.", { devices: waits.passkeys.join("; ") })
            : t("These can open it too: {devices}. If you don't know one, or have lost it, set a password: that removes them all.", { devices: waits.passkeys.join("; ") })}</p>}
      {waits.google && <p className={LEAD}>{t("This Google account can open it too: {who}. If it isn't yours, set a new password: that removes it.", { who: waits.google })}</p>}
      <p className={LEAD}>{waits.password ? t("If it wasn't you, or you aren't sure, set a new password. Until you answer, the old one doesn't work.") : t("Until you answer, only a code by email opens the account.")}</p>
      {/* The first code signed them out (lib/auth/codes.ts), and nothing else says so there. */}
      <p className={LEAD}>{t("If you were signed in on other devices, sign in there again.")}</p>
      <SignInForm go={t("Yes, keep it")} send={async () => (await answer({ keep: true }), signedIn(next, {}))}>
        {() => null}
      </SignInForm>
      <Button onClick={() => setFresh(true)} className="mt-2.5 min-h-11 w-full border-line-strong text-[0.9375rem] whitespace-normal">
        {waits.password ? t("Set a new one") : t("Set a password")}
      </Button>
    </Instead>
  );
}
