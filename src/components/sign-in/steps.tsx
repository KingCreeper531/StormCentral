"use client";

import { ChevronLeft, CircleAlert } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useT } from "@/lib/i18n/use-t";
import { usesFields, WAY_BOOT_SCRIPT } from "@/lib/sign-in-way";
import { GoogleButton, googleWord, goToGoogle, inOurApp } from "../community/google";
import { useDevice } from "../community/passkey";
import { errorText } from "../community/moderation";
import { Button } from "../ui/button";
import { goStep, useQueryString, useRuns } from "./form";

/** Which other ways this server has (sign-in/page.tsx). */
export interface Ways {
  google: boolean;
  /** Six digits by mail. */
  code: boolean;
  /** Face, finger or PIN: the address it works at. */
  passkeys: string | null;
}
const WaysContext = createContext<Ways>({ google: false, code: false, passkeys: null });
export const useWays = () => useContext(WaysContext);
export const WaysProvider = WaysContext.Provider;

const never = () => () => {};
const onlyFields = () => inOurApp();

/** Asks for one thing at a time; the browser's own way back goes back. Both parts stay on the page, so what was typed stays. */
export function Steps({ plain, away = false, device, children }: { /** The words of the button that opens the fields. */ plain: string; /** Another part of the page has taken its place. */ away?: boolean; /** What this device's own way does. */ device: React.ReactNode; children: React.ReactNode }) {
  const t = useT();
  const ways = useWays();
  const query = new URLSearchParams(useQueryString());
  const runs = useRuns();
  const app = useSyncExternalStore(never, onlyFields, () => false);
  const last = useSyncExternalStore(never, usesFields, () => false);
  const able = useDevice(ways.passkeys);
  const canDevice = ways.passkeys !== null && !app;
  const any = (ways.google || (canDevice && able !== false)) && !app;
  const step = query.get("step");
  const fields = !any || step === "password" || (step === null && last);

  useEffect(() => {
    delete document.documentElement.dataset.fields;
    delete document.documentElement.dataset.elsewhere;
  }, []);

  // What came of the way to Google, said until something else is done.
  const word = query.get("problem");
  const said = word && googleWord(t, word);
  const buttons = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const before = useRef<boolean | "away" | null>(null);
  useEffect(() => {
    if (!runs) return;
    if (away) return void (before.current = "away");
    const first = before.current === null;
    if (before.current === fields) return;
    before.current = fields;
    const at = fields ? form.current?.querySelector("input") : [...(buttons.current?.querySelectorAll<HTMLElement>("button") ?? [])].at(first ? 0 : -1);
    if (first && document.activeElement && document.activeElement !== document.body) return;
    // On opening nobody pressed anything: the browser needn't draw a ring around the first button.
    at?.focus({ preventScroll: true, ...(first && !fields && { focusVisible: false }) } as FocusOptions);
  }, [away, fields, runs]);

  return (
    <>
      {(ways.google || ways.code || ways.passkeys) && (
        <>
          <script dangerouslySetInnerHTML={{ __html: WAY_BOOT_SCRIPT }} />
          <style href="sign-in-steps" precedence="low">{`[data-fields] [data-step="ways"]{display:none}[data-fields] [data-step="fields"]{display:block}[data-elsewhere] [data-step="all"]{display:none}`}</style>
        </>
      )}
      {said && (
        <p role="alert" className="mt-4 flex items-start gap-1.5 text-sm leading-5 text-ink">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-nogo" aria-hidden />
          {said}
        </p>
      )}
      {any && (
        <div ref={buttons} data-step="ways" hidden={fields} className="mt-5 space-y-2.5">
          {ways.google && <WithGoogle next={query.get("next")} />}
          {able && device}
          {/* Not before it's known whether the one above comes: nothing moves under a finger. */}
          <Button disabled={!runs || (canDevice && able === null)} onClick={() => goStep("password")} className="min-h-11 w-full border-line-strong text-[0.9375rem] whitespace-normal">
            {plain}
          </Button>
        </div>
      )}
      <div ref={form} data-step="fields" hidden={!fields}>
        {any && (
          <button type="button" onClick={() => goStep(null)} className="mt-3 -mb-2 flex min-h-8 items-center gap-0.5 text-sm font-semibold text-accent hover:underline pointer-coarse:min-h-11">
            <ChevronLeft className="-ml-1 size-4" aria-hidden />
            {t("Other ways to sign in")}
          </button>
        )}
        {children}
        {app && ways.google && <p className="note mt-4">{t("Signing in with Google works in your browser, not in the app yet.")}</p>}
      </div>
    </>
  );
}

function WithGoogle({ next }: { next: string | null }) {
  const t = useT();
  const runs = useRuns();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Back from Google by the browser's own way, the page may be as it was left.
  useEffect(() => {
    const back = (e: PageTransitionEvent) => e.persisted && setBusy(false);
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  return (
    <>
      <GoogleButton
        className="min-h-11 w-full"
        busy={busy}
        disabled={!runs || busy}
        onClick={() => {
          setError(null);
          setBusy(true);
          void goToGoogle({ why: "in", next: next ?? "/" })
            .catch((err: Error) => ({ error: err.message }))
            .then((no) => (setError(no.error), setBusy(false)));
        }}
      />
      {error && (
        <p role="alert" className="note">
          {errorText(t, error)}
        </p>
      )}
    </>
  );
}
