"use client";

import { KeyRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSession } from "@/hooks/queries";
import { useSignOut } from "@/hooks/use-sign-out";
import { useT } from "@/lib/i18n/use-t";
import { safeNext } from "@/lib/safe-next";
import { rememberWay } from "@/lib/sign-in-way";
import { errorText } from "../community/moderation";
import { Button } from "../ui/button";
import Link from "../ui/link";
import { AfterGoogle } from "./after-google";
import { AppDigits } from "./app-digits";
import { signInWithDevice, useSuggestion } from "../community/passkey";
import { CodeWaits, KeepOld, WithCode } from "./code";
import { CreateWithDevice, DeviceButton, Offer, useOnward } from "./device";
import { FOOT, goStep, LEAD, LINK, PasswordField, post, Refusal, ServerNote, SignInForm, TextField, TITLE, useQueryString, useRuns, useSignedIn, WhatFor, type In } from "./form";
import { Instead } from "./instead";
import { Steps, useWays } from "./steps";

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
  const { code, passkeys } = useWays();
  const onward = useOnward();
  /** Nothing came of the browser's own suggestion. */
  const [failed, setFailed] = useState<string | null>(null);
  const byDevice = (mine: In) => {
    rememberWay("passkey");
    return signedIn(nextOf(query), mine);
  };
  useSuggestion(passkeys, "identifier", byDevice, setFailed);
  /** Typed here already when somebody asks for a code instead. */
  const [who, setWho] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const step = new URLSearchParams(query).get("step");
  const away = code && (step === "code" || step === "digits") ? step : null;
  const byCode = (typed: string) => {
    setWho(typed.trim());
    goStep("code");
  };
  if (step === "google") return <AfterGoogle byCode={code ? byCode : undefined} />;
  if (step === "app") return <AppDigits next={nextOf(query)} />;
  if (step === "keep") return <KeepOld next={nextOf(query)} />;
  if (step === "offer" && passkeys) return <Offer next={nextOf(query)} />;
  return (
    <AlreadyIn next={nextOf(query)}>
      {away && <WithCode step={away} who={who} next={nextOf(query)} />}
      {/* Stays on the page behind the code, with what was typed. */}
      <div ref={box} data-step="all" hidden={!!away}>
        <h1 className={TITLE}>{t("Sign in")}</h1>
        <WhatFor />
        {code && <CodeWaits />}
        <Steps plain={t("Use username or email")} away={!!away} device={<DeviceButton act={async () => byDevice(await signInWithDevice())} />}>
          {failed && (
            <p role="alert" className="note mt-4">
              {errorText(t, failed)}
            </p>
          )}
          <SignInForm
            go={t("Sign in")}
            send={async ({ identifier, password }) => {
              const mine = await post<In>("/api/auth/login", { identifier, password });
              rememberWay("password");
              return onward(nextOf(query), mine);
            }}
          >
            {(wrong) => (
              <>
                <TextField first name="identifier" label={t("Username or email")} wrong={wrong} required autoComplete="username webauthn" {...NAME} />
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
          {code && (
            <p className="mt-3 text-center text-sm leading-5">
              <button type="button" className={LINK} onClick={() => byCode(box.current?.querySelector<HTMLInputElement>("[name=identifier]")?.value ?? "")}>
                {t("Email me a sign-in code instead")}
              </button>
            </p>
          )}
        </Steps>
        <p className={FOOT}>
          {t("No account yet?")}{" "}
          <Link href={withNext("/register", query)} className={LINK}>
            {t("Create an account")}
          </Link>
        </p>
        <ServerNote />
      </div>
    </AlreadyIn>
  );
}

/** /register */
export function CreateAccount() {
  const t = useT();
  const query = useQueryString();
  const signedIn = useSignedIn();
  const { passkeys } = useWays();
  const device = new URLSearchParams(query).get("step") === "device" && passkeys !== null;
  return (
    <AlreadyIn next={nextOf(query)}>
      {device && <CreateWithDevice next={nextOf(query)} />}
      <div data-step="all" hidden={device}>
        <h1 className={TITLE}>{t("Create an account")}</h1>
        <WhatFor />
        <Steps plain={t("Use an email and password")} away={device} device={<DeviceButton act={async () => goStep("device")} />}>
          <SignInForm
            go={t("Create account")}
            send={async ({ email, username, password }) => {
              const mine = await post<In>("/api/auth/register", { email, username, password });
              rememberWay("password");
              return signedIn(nextOf(query), mine);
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
        </Steps>
        <p className={FOOT}>
          {t("Already have an account?")}{" "}
          <Link href={withNext("/login", query)} className={LINK}>
            {t("Sign in")}
          </Link>
        </p>
        <ServerNote />
      </div>
    </AlreadyIn>
  );
}

/** /forgot-password: a link by mail that works once. */
export function ForgotPassword() {
  const t = useT();
  const { code } = useWays();
  const [sent, setSent] = useState<string | null>(null);
  if (sent)
    return (
      <Instead title={t("Check your email")}>
        <p className={LEAD}>{t("If an account uses {email}, we've sent a link there. Open it to choose a new password. It works once, for 30 minutes.", { email: sent })}</p>
        {code ? (
          <p className={LEAD}>
            {t("No email after a few minutes? Look in your spam or junk folder. You can also sign in with a code by email.")}{" "}
            <Link href="/login?step=code" className={LINK}>
              {t("Email me a code")}
            </Link>
          </p>
        ) : (
          <p className={LEAD}>{t("No email after a few minutes? Look in your spam or junk folder. If it isn't there, try again later.")}</p>
        )}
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
  /** What opened the account until now, and doesn't any more. */
  const [left, setLeft] = useState<"google" | "all" | null>(null);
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
  if (left)
    return (
      <Instead title={t("Your new password is saved")} Icon={KeyRound}>
        <p className={LEAD}>
          {left === "google"
            ? t("From now on it's the only way into your account: Google doesn't open it any more. If you want it to, add it again in Settings.")
            : t("From now on you sign in with it, or with a code by email: Google and your devices' Face ID, fingerprint or PIN don't open the account any more. You can add them again in Settings.")}
        </p>
        <Button variant="primary" onClick={() => signedIn(null, {})} className="mt-5 min-h-11 w-full text-[0.9375rem] font-semibold">
          {t("Go on")}
        </Button>
        <p className={FOOT}>
          <button type="button" onClick={() => signedIn("/settings#account", {})} className={LINK}>
            {t("Open Settings")}
          </button>
        </p>
      </Instead>
    );
  return (
    <>
      <h1 className={TITLE}>{t("Choose a new password")}</h1>
      <p className={LEAD}>{t("You'll be signed in here and signed out on your other devices.")}</p>
      <SignInForm
        go={t("Save new password")}
        send={async ({ password }) => {
          setLate(false);
          const saved = await post<In & { next?: string; left?: "google" | "all" }>("/api/auth/reset", { token, password }).catch((err: Error) => {
            const over = err.message.includes("expired");
            // Its answer got lost on the way: the link is used up, and the password may well be the new one.
            if (over && unsure.current) throw new Error("Your new password may be saved already. Try to sign in with it.");
            if (!(err instanceof Refusal)) unsure.current = true;
            setLate(over);
            throw err;
          });
          rememberWay("password");
          if (saved.left) setLeft(saved.left);
          else return signedIn(saved.next ?? null, saved);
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
