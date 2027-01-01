"use client";

import { AppWindow, ChevronLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { rememberWay } from "@/lib/sign-in-way";
import { goToGoogle } from "../community/google";
import { errorText } from "../community/moderation";
import { FOOT, goStep, LEAD, LEAVING, LINK, post, SignInForm, TextField, TITLE, useQueryString } from "./form";

const enough = (typed: string) => typed.replace(/\D/g, "").length === 6;

/** In our apps, while Google is open in the device's browser: takes the six digits that one shows afterwards (lib/auth/app-page.ts). */
export function AppDigits({ next }: { next: string | null }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  // The browser's link back to the Android app brings them along.
  const brought = new URLSearchParams(useQueryString()).get("digits") ?? "";
  const sent = useRef("");
  useEffect(() => {
    const field = box.current?.querySelector("input");
    field?.focus({ preventScroll: true });
    if (!field || !enough(brought) || sent.current === brought) return;
    sent.current = brought;
    field.value = brought;
    field.form?.requestSubmit();
  }, [brought]);
  const [error, setError] = useState<string | null>(null);
  return (
    <div ref={box}>
      <button type="button" onClick={() => goStep(null)} className="-mt-1 mb-2 flex min-h-8 items-center gap-0.5 text-sm font-semibold text-accent hover:underline pointer-coarse:min-h-11">
        <ChevronLeft className="-ml-1 size-4" aria-hidden />
        {t("Other ways to sign in")}
      </button>
      <AppWindow className="mb-3 size-6 text-ink-2" strokeWidth={1.75} aria-hidden />
      <h1 className={TITLE}>{t("Go on in your browser")}</h1>
      <p role="status" className={LEAD}>
        {t("Google has opened there. Choose your account. You'll then see six digits: type them here.")}
      </p>
      <SignInForm
        go={t("Sign in")}
        send={async ({ code }) => {
          const { to } = await post<{ to: string }>("/api/auth/google/app", { code });
          if (!to.startsWith("/login?problem=")) rememberWay("google");
          window.location.assign(to);
          return LEAVING;
        }}
      >
        {(wrong) => (
          <TextField
            name="code"
            label={t("Six digits from your browser")}
            wrong={wrong}
            required
            inputMode="numeric"
            autoComplete="off"
            maxLength={20}
            className="text-lg tracking-[0.2em] tabular-nums md:text-lg pointer-coarse:text-lg"
            onChange={(e) => enough(e.currentTarget.value) && e.currentTarget.form?.requestSubmit()}
          />
        )}
      </SignInForm>
      <p className={FOOT}>
        {t("No browser?")}{" "}
        <button
          type="button"
          className={LINK}
          onClick={() => {
            setError(null);
            void goToGoogle({ why: "in", next: next ?? "/" })
              .catch((err: Error) => ({ error: err.message }))
              .then((no) => setError(no.error || null));
          }}
        >
          {t("Open Google again")}
        </button>
      </p>
      {error && (
        <p role="alert" className="note mt-2">
          {errorText(t, error)}
        </p>
      )}
    </div>
  );
}
