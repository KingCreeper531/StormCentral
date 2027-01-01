"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Eye, EyeOff, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { qk, type SessionUser } from "@/hooks/queries";
import { currentLang, useT } from "@/lib/i18n/use-t";
import { PUBLIC_APP_URL } from "@/lib/platform";
import { safeNext } from "@/lib/safe-next";
import { cn } from "@/lib/utils";
import { errorText } from "../community/moderation";
import { Button } from "../ui/button";

const never = () => () => {};
const watching = new Set<() => void>();
const onUrl = (changed: () => void) => {
  watching.add(changed);
  window.addEventListener("popstate", changed);
  return () => {
    watching.delete(changed);
    window.removeEventListener("popstate", changed);
  };
};
/** Empty on the server, so that the form is in the page as it's sent: on a slow line it's there long before our code. */
export const useQueryString = () => useSyncExternalStore(onUrl, () => window.location.search, () => "");
/**
 * Another part of the same page, without loading anything. The browser's way back undoes it, unless it takes this part's
 * place (`instead`). Null: the buttons. `late`: what somebody came back with from Google is over. `next`: where to
 * afterwards, if that's new.
 */
export function goStep(step: "password" | "code" | "digits" | "keep" | "device" | "offer" | "app" | "late" | null, instead = step === "late", next?: string) {
  const url = new URL(window.location.href);
  url.searchParams.delete("problem");
  url.searchParams.delete("digits");
  if (next) url.searchParams.set("next", next);
  if (step === "late") {
    url.searchParams.delete("step");
    url.searchParams.set("problem", "late");
  } else url.searchParams.set("step", step ?? "ways");
  if (instead) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  watching.forEach((f) => f());
}

/** Who they are, with the answer that lets them in. */
export interface In {
  user?: SessionUser | null;
}
/** What a form's `send` ends with when the page is on its way out: its button stays busy until then. */
export const LEAVING = "leaving";

/**
 * In: what the app shows is this person's from now on. Nobody waits for that: who they are came with the answer, and the
 * rest is asked for behind the next page.
 */
export function useSignedIn() {
  const qc = useQueryClient();
  const router = useRouter();
  return (next: string | null, { user }: In) => {
    if (user) qc.setQueryData(qk.session, user);
    else void qc.invalidateQueries({ queryKey: qk.session });
    void qc.invalidateQueries({ queryKey: ["posts"] });
    router.push(safeNext(next));
    router.refresh();
    return LEAVING;
  };
}

/** Our code has taken over. Before that a form would be sent the browser's own way. */
export const useRuns = () => useSyncExternalStore(never, () => true, () => false);

export interface Wrong {
  error: string;
  /** The name of the field it's about; without one it's said above the button. */
  field?: string;
  /** An account has that address already (api/auth/google/finish). */
  known?: boolean;
  /** Answered already (api/auth/code/keep). */
  over?: boolean;
  /** Has to sign in once more first (api/auth/passkey/own). */
  again?: boolean;
  /** A key that opens nothing here any more, for the browser to forget (api/auth/passkey/in). */
  unknown?: object;
}
export class Refusal extends Error {
  constructor(readonly wrong: Wrong) {
    super(wrong.error);
  }
}

/** After this somebody hears that it's taking long, and has the button back. */
const PATIENCE_MS = 15_000;

/** For what a press did: free again at once, or if the page is on its way out, only should that never come. */
export const untilLeft = (free: () => void) => (said: unknown) => void (said === LEAVING ? setTimeout(free, PATIENCE_MS) : free());

/** JSON to our server, with the language of the page for a mail about it; what it refuses is thrown, with the field it's about. Any other error: it's not known whether it got there. */
export async function post<T = unknown>(url: string, body: object): Promise<T> {
  const enough = AbortSignal.timeout(PATIENCE_MS);
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, lang: currentLang() }), signal: enough }).catch((err: Error) => {
    if (enough.aborted) throw new Error("This is taking long. The connection may be weak. Try again.");
    throw navigator.onLine === false ? new Error("No connection. Sign in when you're online again.") : err;
  });
  const data = (await res.json().catch(() => ({}))) as T & Partial<Wrong>;
  if (!res.ok) throw new Refusal({ error: data.error ?? "Something went wrong. Try again.", field: data.field, known: data.known, over: data.over, unknown: data.unknown, again: data.again });
  return data;
}

export const TITLE = "text-[1.625rem] leading-8 font-[680] tracking-[-0.02em] text-balance text-ink";
export const LEAD = "mt-2 text-[0.9375rem] leading-[1.375rem] text-ink-2 [overflow-wrap:anywhere]";
export const FOOT = "mt-5 text-sm leading-5 text-ink-2";
/** A link within a line. Under a finger it's 44 px tall without pushing the lines around it apart. */
export const LINK = "font-semibold text-accent hover:underline pointer-coarse:py-3";
const BOX = "h-11 w-full rounded-[var(--radius-control)] border bg-surface-2 px-3 text-base text-ink outline-offset-1 md:text-[0.9375rem] pointer-coarse:text-base";

/** What an account is for, and that nobody needs one for what matters most. */
export function WhatFor() {
  const t = useT();
  return (
    <>
      <p className={LEAD}>{t("For sending weather reports, confirming other people's, and the same settings on every device.")}</p>
      <p className={cn(LEAD, "font-medium text-ink")}>{t("Warnings, radar and the forecast work without an account.")}</p>
    </>
  );
}

/**
 * One form: sends once, says a mistake beside its field and puts the cursor there (a screen reader hears it with the
 * field), and keeps its button above a phone's keyboard.
 */
export function SignInForm({ send, go, children }: { send: (values: Record<string, string>) => Promise<unknown>; /** The button's words. */ go: string; children: (wrong: Wrong | null) => React.ReactNode }) {
  const t = useT();
  const runs = useRuns();
  const form = useRef<HTMLFormElement>(null);
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const field = wrong?.field && form.current?.elements.namedItem(wrong.field);
    if (!(field instanceof HTMLInputElement)) return;
    field.focus();
    // The next code takes its place, typed or pasted.
    if (field.autocomplete === "one-time-code") field.select();
  }, [wrong]);

  useEffect(() => {
    const seen = window.visualViewport;
    if (!seen) return;
    const show = () => {
      const on = document.activeElement;
      // Only while a keyboard takes a part of the window, and not while somebody has zoomed in to read.
      if (!(on instanceof HTMLInputElement) || !form.current?.contains(on) || seen.scale > 1.05 || window.innerHeight - seen.height < 120) return;
      form.current.querySelector("[type=submit]")?.scrollIntoView({ block: "nearest" });
      on.scrollIntoView({ block: "nearest" });
    };
    seen.addEventListener("resize", show);
    return () => seen.removeEventListener("resize", show);
  }, []);

  return (
    <form
      ref={form}
      // Never in the address, whatever goes wrong.
      method="post"
      noValidate
      className="mt-5 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const values = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        setWrong(null);
        setPending(true);
        send(values)
          .then(untilLeft(() => setPending(false)))
          .catch((err: Error) => {
            setPending(false);
            setWrong({ error: err.message, field: err instanceof Refusal && err.wrong.field && err.wrong.field in values ? err.wrong.field : undefined });
          });
      }}
    >
      {children(wrong)}
      {wrong && !wrong.field && (
        <p role="alert" className="flex items-start gap-1.5 text-sm leading-5 text-ink">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-nogo" aria-hidden />
          {errorText(t, wrong.error)}
        </p>
      )}
      <Button type="submit" variant="primary" disabled={!runs} aria-busy={pending} className="min-h-11 w-full scroll-mb-3 text-[0.9375rem] font-semibold whitespace-normal">
        {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
        {go}
      </Button>
    </form>
  );
}

interface FieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "id" | "name"> {
  name: string;
  label: string;
  hint?: string;
  wrong: Wrong | null;
  /** The form's first field: the cursor is there. */
  first?: boolean;
  /** Beside the label. */
  beside?: React.ReactNode;
}

/** A field with its label above, and what's wrong with it below. */
export function TextField({ name, label, hint, wrong, first, beside, className, children, ...rest }: FieldProps) {
  const t = useT();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Not over where somebody already is, and nothing jumps.
    if (first && (document.activeElement === document.body || !document.activeElement)) input.current?.focus({ preventScroll: true });
  }, [first]);
  const bad = wrong?.field === name ? wrong.error : null;
  return (
    // Above the field, but after it for a keyboard: from the name on to the password. With large letters it takes a line of its own.
    <div className="flex flex-wrap justify-between gap-x-3">
      <label htmlFor={id} className="order-1 mb-1.5 text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative order-3 w-full">
        <input
          ref={input}
          id={id}
          name={name}
          aria-invalid={bad ? true : undefined}
          aria-describedby={bad || hint ? `${id}-note` : undefined}
          className={cn(BOX, bad ? "border-nogo" : "border-line-strong", className)}
          {...rest}
        />
        {children}
      </div>
      {beside && <div className="order-2 mb-1.5 leading-5">{beside}</div>}
      {bad ? (
        <p id={`${id}-note`} role="alert" className="order-4 mt-1.5 w-full flex items-start gap-1.5 text-sm leading-5 text-ink">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-nogo" aria-hidden />
          {errorText(t, bad)}
        </p>
      ) : (
        hint && (
          <p id={`${id}-note`} className="note order-4 mt-1.5 w-full">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function PasswordField(props: FieldProps) {
  const t = useT();
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <TextField {...props} type={shown ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="pr-12">
      <button type="button" aria-label={shown ? t("Hide the password") : t("Show the password")} title={shown ? t("Hide the password") : t("Show the password")} onClick={() => setShown(!shown)} className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-[var(--radius-control)] text-ink-2 hover:text-ink">
        <Icon className="size-[1.125rem]" aria-hidden />
      </button>
    </TextField>
  );
}

const OURS = new URL(PUBLIC_APP_URL).host;
/** Which server holds the account, where it isn't ours: another copy, or (older Windows apps) only that computer. */
export function ServerNote() {
  const t = useT();
  const host = useSyncExternalStore(never, () => window.location.host, () => "");
  if (!host || host === OURS) return null;
  return (
    <p className="note mt-4">
      {/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)
        ? t("Accounts on this server are stored only on this computer. Update the app to use the shared spotter network.")
        : t("Account server: {host}", { host })}
    </p>
  );
}
