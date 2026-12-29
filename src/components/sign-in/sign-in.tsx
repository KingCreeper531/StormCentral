"use client";

import { useQueryClient } from "@tanstack/react-query";
import { MailCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { qk } from "@/hooks/queries";
import { useT } from "@/lib/i18n/use-t";
import { safeNext } from "@/lib/safe-next";
import Link from "../ui/link";
import { FOOT, LEAD, LINK, PasswordField, post, ServerNote, SignInForm, TextField, TITLE, useQueryString, useRuns, WhatFor } from "./form";

/** In: what the page shows is this person's from now on. */
function useSignedIn() {
  const qc = useQueryClient();
  const router = useRouter();
  return async (next: string | null) => {
    await Promise.all([qc.invalidateQueries({ queryKey: qk.session }), qc.invalidateQueries({ queryKey: ["posts"] })]);
    router.push(safeNext(next));
    router.refresh();
  };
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
    <>
      <h1 className={TITLE}>{t("Sign in")}</h1>
      <WhatFor />
      <SignInForm
        go={t("Sign in")}
        send={async ({ identifier, password }) => {
          await post("/api/auth/login", { identifier, password });
          await signedIn(nextOf(query));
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
    </>
  );
}

/** /register */
export function CreateAccount() {
  const t = useT();
  const query = useQueryString();
  const signedIn = useSignedIn();
  return (
    <>
      <h1 className={TITLE}>{t("Create an account")}</h1>
      <WhatFor />
      <SignInForm
        go={t("Create account")}
        send={async ({ email, username, password }) => {
          await post("/api/auth/register", { email, username, password });
          await signedIn(nextOf(query));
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
    </>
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
          await post("/api/auth/reset", { token, password }).catch((err: Error) => {
            setLate(err.message.includes("expired"));
            throw err;
          });
          await signedIn(null);
        }}
      >
        {(wrong) => <PasswordField first name="password" label={t("New password")} hint={t("At least 10 characters.")} wrong={wrong} required autoComplete="new-password" />}
      </SignInForm>
      {late && another}
    </>
  );
}
