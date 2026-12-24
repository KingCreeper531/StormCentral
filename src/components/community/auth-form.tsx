"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState, useSyncExternalStore } from "react";
import { qk } from "@/hooks/queries";
import { useT } from "@/lib/i18n/use-t";
import { Button, TEXT_LINK } from "../ui/button";
import { PAGE_TITLE } from "../ui/section";
import { errorText } from "./moderation";

/** Only same-site paths are allowed as post-login redirects (control characters and backslashes can turn a path into another host). */
function safeNext(next: string | null) {
  if (!next || !next.startsWith("/") || /[\u0000-\u001f\\]/.test(next)) return "/";
  try {
    const url = new URL(next, window.location.origin);
    return url.origin === window.location.origin ? `${url.pathname}${url.search}${url.hash}` : "/";
  } catch {
    return "/";
  }
}

/** DESIGN.md input recipe; 16 px text on touch devices so iOS doesn't zoom on focus. */
export const INPUT =
  "h-9 w-full rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 text-sm text-ink outline-none focus:border-accent pointer-coarse:h-11 pointer-coarse:text-base";

export function Field({ id, label, hint, optional, children }: { id: string; label: string; hint?: string; optional?: boolean; children: React.ReactNode }) {
  const t = useT();
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-ink-2">
          {label}
        </label>
        {optional && <span className="note">{t("Optional")}</span>}
      </div>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="note mt-1.5">
          {hint}
        </p>
      )}
    </div>
  );
}

const noSubscribe = () => () => {};

/**
 * Which server holds the account. Accounts live on one server: the shared
 * website, or (older Windows app versions) only on that PC.
 */
function ServerNote() {
  const t = useT();
  const host = useSyncExternalStore(noSubscribe, () => location.host, () => "");
  if (!host) return null;
  const local = /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host);
  return (
    <p className="note mt-4">
      {local
        ? t("Accounts on this server are stored only on this computer. Update the app to use the shared spotter network.")
        : t("Account server: {host}", { host })}
    </p>
  );
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  // Passed on to the other form as is; checked when it is used.
  const next = params.get("next") ?? "/";
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setPending(true);
    const form = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Something went wrong");
      await qc.invalidateQueries({ queryKey: qk.session });
      await qc.invalidateQueries({ queryKey: ["posts"] });
      router.push(safeNext(next));
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  };

  const login = mode === "login";
  // The sentence with its two links in place of the placeholders (fill leaves unknown ones as they are).
  const agreement = t("I'm 13 or older, and I agree to the {guidelines} and the {privacy}.")
    .split(/(\{guidelines\}|\{privacy\})/)
    .map((part) =>
      part === "{guidelines}" ? (
        <Link key={part} href="/community/guidelines" target="_blank" className="text-accent underline-offset-2 hover:underline">
          {t("community guidelines")}
        </Link>
      ) : part === "{privacy}" ? (
        <Link key={part} href="/privacy" target="_blank" className="text-accent underline-offset-2 hover:underline">
          {t("privacy policy")}
        </Link>
      ) : (
        part
      ),
    );

  return (
    <div className="page-section mx-auto w-full max-w-[400px] pt-0 sm:mt-6">
      <h1 className={PAGE_TITLE}>{login ? t("Sign in") : t("Create an account")}</h1>
      <p className="mt-1.5 text-[0.90625rem] leading-[1.3125rem] text-ink-2">
        {login
          ? t("Post weather reports and confirm observations from other spotters.")
          : t("An account lets you post weather reports and confirm other spotters' observations.")}
      </p>

      <form onSubmit={onSubmit} className="mt-5 space-y-4" noValidate>
        {mode === "register" ? (
          <>
            <Field id={id("username")} label={t("Username")} hint={t("3 to 24 letters, numbers or underscores.")}>
              <input
                id={id("username")}
                name="username"
                required
                minLength={3}
                maxLength={24}
                pattern="[A-Za-z0-9_]+"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-describedby={`${id("username")}-hint`}
                className={INPUT}
              />
            </Field>
            <Field id={id("displayName")} label={t("Display name")} optional>
              <input id={id("displayName")} name="displayName" maxLength={40} autoComplete="nickname" className={INPUT} />
            </Field>
            <Field id={id("email")} label={t("Email")}>
              <input id={id("email")} name="email" type="email" required autoComplete="email" inputMode="email" className={INPUT} />
            </Field>
            <Field id={id("password")} label={t("Password")} hint={t("At least 10 characters.")}>
              <input
                id={id("password")}
                name="password"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
                aria-describedby={`${id("password")}-hint`}
                className={INPUT}
              />
            </Field>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink-2">
              <input type="checkbox" name="agree" value="yes" required className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]" />
              <span className="min-w-0">{agreement}</span>
            </label>
          </>
        ) : (
          <>
            <Field id={id("identifier")} label={t("Username or email")}>
              <input
                id={id("identifier")}
                name="identifier"
                required
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className={INPUT}
              />
            </Field>
            <Field id={id("password")} label={t("Password")}>
              <input id={id("password")} name="password" type="password" required autoComplete="current-password" className={INPUT} />
            </Field>
            <p className="-mt-3 text-right">
              <Link href="/forgot-password" className={TEXT_LINK}>
                {t("Forgot your password?")}
              </Link>
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="rounded-[var(--radius-control)] border border-nogo/30 bg-nogo/10 px-3 py-2 note">
            {errorText(t, error)}
          </p>
        )}
        <Button type="submit" variant="primary" disabled={pending} className="w-full">
          {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {login ? t("Sign in") : t("Create account")}
        </Button>
      </form>

      <ServerNote />
      <p className="mt-5 border-t border-line pt-4 note">
        {login ? (
          <>
            {t("No account yet?")}{" "}
            <Link href={`/register?next=${encodeURIComponent(next)}`} className="font-semibold text-accent hover:underline">
              {t("Create an account")}
            </Link>
          </>
        ) : (
          <>
            {t("Already have an account?")}{" "}
            <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-accent hover:underline">
              {t("Sign in")}
            </Link>
          </>
        )}
      </p>
    </div>
  );
}
