"use client";

import { useQueryClient } from "@tanstack/react-query";
import { MailCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { qk, useSession, type SessionUser } from "@/hooks/queries";
import { useSignOut } from "@/hooks/use-sign-out";
import { useT } from "@/lib/i18n/use-t";
import { safeNext } from "@/lib/safe-next";
import { Button } from "../ui/button";
import Link from "../ui/link";
import { FOOT, LEAD, LINK, PasswordField, post, Refusal, ServerNote, SignInForm, TextField, TITLE, useQueryString, useRuns, WhatFor } from "./form";

/**
 * In: what the app shows is this person's from now on. Nobody waits for that: who they are came with the answer, and the
 * rest is asked for behind the next page.
 */
function useSignedIn() {
  const qc = useQueryClient();
  const router = useRouter();
  return (next: string | null, { user }: { user?: SessionUser | null }) => {
    if (user) qc.setQueryData(qk.session, user);
    else void qc.invalidateQueries({ queryKey: qk.session });
    void qc.invalidateQueries({ queryKey: ["posts"] });
    router.push(safeNext(next));
    router.refresh();
  };
}
interface In {
  user?: SessionUser | null;
}

/** For who opens the page signed in already: on to where they wanted to go, or who they are, with a way out. */
function AlreadyIn({ next, children }: { next: string | null; children: React.ReactNode }) {
  const t = useT();
  const router = useRouter();
  const user = useSession().data;
  const signOut = useSignOut();
  const [failed, setFailed] = useState(false);
  // Known only of the page as it was opened: whoever signs in here is on their way by themselves.
  const [opened, setOpened] = useState<"unknown" | "in" | "out">("unknown");
  if (opened === "unknown" && user !== undefined) setOpened(user ? "in" : "out");
  const goes = opened === "in" && next !== null;
  useEffect(() => {
    if (goes) router.replace(safeNext(next));
  }, [goes, next, router]);
  if (opened !== "in" || !user) return children;
  return (
    <>
      <h1 className={TITLE}>{t("Signed in as {name}", { name: user.displayName })}</h1>
      <p className={LEAD}>@{user.username}</p>
      <Button variant="primary" onClick={() => router.push(safeNext(next))} className="mt-5 min-h-11 w-full text-[0.9375rem] font-semibold">
        {t("Go on")}
      </Button>
      <Button onClick={() => void signOut().then((ok) => (setFailed(!ok), ok && setOpened("out")))} className="mt-2.5 min-h-11 w-full text-[0.9375rem]">
        {t("Sign out")}
      </Button>
      {failed && (
        <p role="alert" className="note mt-3">
          {t("Something went wrong. Try again.")}
        </p>
      )}
    </>
  );
}
const nextOf = (query: string) => new URLSearchParams(query).get("next");
/** To the page beside this one, with where somebody wants to go afterwards. */
const withNext = (path: string, query: string) => (nextOf(query) ? `${path}?next=${encodeURIComponent(nextOf(query)!)}` : path);

const NAME = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false } as const;

/** /login */
export function SignIn() {
  const t = useT();
  const query = useQueryString();
  const signedIn = useSignedIn();
  return (
    <AlreadyIn next={nextOf(query)}>
      <h1 className={TITLE}>{t("Sign in")}</h1>
      <WhatFor />
      <SignInForm
        go={t("Sign in")}
        send={async ({ identifier, password }) => {
          signedIn(nextOf(query), await post<In>("/api/auth/login", { identifier, password }));
        }}
      >
        {(wrong) => (
          <>
            <TextField first name="identifier" label={t("Username or email")} wrong={wrong} required autoComplete="username" {...NAME} />
            <PasswordField
              name="password"
              label={t("Password")}
              wrong={wrong}
              required
              autoComplete="current-password"
              beside={
                <Link href="/forgot-password" className="text-sm font-semibold text-accent hover:underline pointer-coarse:-my-3 pointer-coarse:py-3">
                  {t("Forgot your password?")}
                </Link>
              }
            />
          </>
        )}
      </SignInForm>
      <p className={FOOT}>
        {t("No account yet?")}{" "}
        <Link href={withNext("/register", query)} className={LINK}>
          {t("Create an account")}
        </Link>
      </p>
      <ServerNote />
    </AlreadyIn>
  );
}

/** /register */
export function CreateAccount() {
  const t = useT();
  const query = useQueryString();
  const signedIn = useSignedIn();
  return (
    <AlreadyIn next={nextOf(query)}>
      <h1 className={TITLE}>{t("Create an account")}</h1>
      <WhatFor />
      <SignInForm
        go={t("Create account")}
        send={async ({ email, username, password }) => {
          signedIn(nextOf(query), await post<In>("/api/auth/register", { email, username, password }));
        }}
      >
        {(wrong) => (
          <>
            <TextField first name="email" label={t("Email")} wrong={wrong} type="email" inputMode="email" required autoComplete="email" {...NAME} />
            <TextField name="username" label={t("Username")} hint={t("This is the name others see on your reports.")} wrong={wrong} required maxLength={24} autoComplete="username" {...NAME} />
            <PasswordField name="password" label={t("Password")} hint={t("At least 10 characters.")} wrong={wrong} required autoComplete="new-password" />
          </>
        )}
      </SignInForm>
      <p className={FOOT}>
        {t("Already have an account?")}{" "}
        <Link href={withNext("/login", query)} className={LINK}>
          {t("Sign in")}
        </Link>
      </p>
      <ServerNote />
    </AlreadyIn>
  );
}

/** What took the form's place, read out and where the keyboard goes on. */
function Instead({ title, children }: { title: string; children: React.ReactNode }) {
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus(), []);
  return (
    <>
      <MailCheck className="mb-3 size-6 text-ink-2" strokeWidth={1.75} aria-hidden />
      <h1 ref={head} tabIndex={-1} className={`${TITLE} outline-none`}>
        {title}
      </h1>
      {children}
    </>
  );
}

/** /forgot-password: a link by mail that works once. */
export function ForgotPassword() {
  const t = useT();
  const [sent, setSent] = useState<string | null>(null);
  if (sent)
    return (
      <Instead title={t("Check your email")}>
        <p className={LEAD}>{t("If an account uses {email}, a link is on its way. It works once, for 30 minutes. Look in your spam folder too.", { email: sent })}</p>
        <p className={FOOT}>
          <button type="button" onClick={() => setSent(null)} className={LINK}>
            {t("Use another email")}
          </button>
        </p>
      </Instead>
    );
  return (
    <>
      <h1 className={TITLE}>{t("Reset your password")}</h1>
      <p className={LEAD}>{t("Enter your account's email and we'll send you a link to choose a new one.")}</p>
      <SignInForm
        go={t("Send reset link")}
        send={async ({ email }) => {
          await post("/api/auth/forgot", { email });
          setSent(email!.trim());
        }}
      >
        {(wrong) => <TextField first name="email" label={t("Email")} wrong={wrong} type="email" inputMode="email" required autoComplete="email" {...NAME} />}
      </SignInForm>
      <p className={FOOT}>
        {t("Remembered it?")}{" "}
        <Link href="/login" className={LINK}>
          {t("Sign in")}
        </Link>
      </p>
    </>
  );
}

/** /reset-password?token=…: a new password from the mailed link. */
export function ResetPassword() {
  const t = useT();
  const token = new URLSearchParams(useQueryString()).get("token");
  const signedIn = useSignedIn();
  const [late, setLate] = useState(false);
  const unsure = useRef(false);
  const another = (
    <p className={FOOT}>
      <Link href="/forgot-password" className={LINK}>
        {t("Send a new reset link")}
      </Link>
    </p>
  );
  // Known once our code runs: until then the form stands there, which is what nearly everybody needs.
  const runs = useRuns();
  if (runs && !token)
    return (
      <>
        <h1 className={TITLE}>{t("Reset link missing")}</h1>
        <p className={LEAD}>{t("Open the link from your email again, or ask for a new one.")}</p>
        {another}
      </>
    );
  return (
    <>
      <h1 className={TITLE}>{t("Choose a new password")}</h1>
      <p className={LEAD}>{t("You'll be signed in here and signed out on your other devices.")}</p>
      <SignInForm
        go={t("Save new password")}
        send={async ({ password }) => {
          setLate(false);
          const saved = await post<In>("/api/auth/reset", { token, password }).catch((err: Error) => {
            const over = err.message.includes("expired");
            // Its answer got lost on the way: the link is used up, and the password may well be the new one.
            if (over && unsure.current) throw new Error("Your new password may be saved already. Try to sign in with it.");
            if (!(err instanceof Refusal)) unsure.current = true;
            setLate(over);
            throw err;
          });
          signedIn(null, saved);
        }}
      >
        {(wrong) => <PasswordField first name="password" label={t("New password")} hint={t("At least 10 characters.")} wrong={wrong} required autoComplete="new-password" />}
      </SignInForm>
      {late && another}
      <p className={FOOT}>
        <Link href="/login" className={LINK}>
          {t("Sign in")}
        </Link>
      </p>
    </>
  );
}
