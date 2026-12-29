"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";
import Link from "@/components/ui/link";
import { useId, useState } from "react";
import { currentLang, useT } from "@/lib/i18n/use-t";
import { Button, TEXT_LINK } from "../ui/button";
import { Section } from "../ui/section";
import { Again } from "../settings/again";
import { StillOpens, type Ways } from "../settings/google-panel";
import { Field, INPUT } from "./field";
import { errorText } from "./moderation";

/** `again`: an account without a password has to sign in once more first. */
class Refused extends Error {
  constructor(message: string, readonly again = false) {
    super(message);
  }
}

async function post(url: string, body: object): Promise<void> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, lang: currentLang() }) });
  const data = (await res.json().catch(() => ({}))) as { error?: string; again?: boolean };
  if (!res.ok) throw new Refused(data.error ?? "Something went wrong. Try again.", data.again);
}

function useSubmit() {
  const [error, setError] = useState<string | null>(null);
  const [again, setAgain] = useState(false);
  const [pending, setPending] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setAgain(false);
    setPending(true);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
      setAgain(err instanceof Refused && err.again);
    } finally {
      setPending(false);
    }
  };
  return { error, setError, again, pending, run };
}

function ErrorText({ error }: { error: string | null }) {
  const t = useT();
  if (!error) return null;
  return (
    <p role="alert" className="rounded-[var(--radius-control)] border border-nogo/30 bg-nogo/10 px-3 py-2 note">
      {errorText(t, error)}
    </p>
  );
}

function Done({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="flex items-start gap-2 rounded-[var(--radius-control)] border border-go/30 bg-go/10 px-3 py-2.5 text-sm text-ink">
      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-go" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Settings → Account: change password while signed in, or set the first one. */
export function ChangePasswordPanel({ ways }: { ways: Ways }) {
  const { password: hasPassword, google, passkeys, paused } = ways;
  /** What else opens the account. */
  const others = [...(google ? [`Google (${google.email})`] : []), ...passkeys.map((k) => k.name)];
  const t = useT();
  const uid = useId();
  const qc = useQueryClient();
  const { error, setError, again, pending, run } = useSubmit();
  const [done, setDone] = useState<"changed" | "alone" | null>(null);
  /** The one just changed to, as long as this stays open: for what's offered right after it. */
  const [changed, setChanged] = useState<string | null>(null);
  return (
    <Section title={t("Password")} subtitle={hasPassword ? t("Changing it signs you out on your other devices") : t("This account has none yet")}>
      {paused && (
        <p className="mb-4 rounded-[var(--radius-control)] border border-line bg-surface-2 p-3 text-sm text-ink-2">
          {t("Your password doesn't work yet: we still need to know if you chose it.")}{" "}
          <Link href="/login?step=keep&next=/settings%23account" className={TEXT_LINK}>
            {t("Answer now")}
          </Link>
        </p>
      )}
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          const password = String(f.get("password") ?? "");
          if (password !== String(f.get("confirm") ?? "")) return setError("The two new passwords don't match");
          setDone(null);
          setChanged(null);
          void run(async () => {
            const alone = f.get("alone") === "on";
            await post("/api/auth/password", { ...(hasPassword && { current: String(f.get("current") ?? "") }), password, alone });
            form.reset();
            setDone(alone ? "alone" : "changed");
            if (hasPassword && !alone) setChanged(password);
            if (!hasPassword || alone) await qc.invalidateQueries({ queryKey: ["account"] });
          });
        }}
      >
        {hasPassword && (
          <Field id={`${uid}-current`} label={t("Current password")}>
            <input id={`${uid}-current`} name="current" type="password" required autoComplete="current-password" className={INPUT} />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${uid}-password`} label={t("New password")} hint={t("At least 10 characters.")}>
            <input id={`${uid}-password`} name="password" type="password" required minLength={10} autoComplete="new-password" className={INPUT} />
          </Field>
          <Field id={`${uid}-confirm`} label={t("Type it again")}>
            <input id={`${uid}-confirm`} name="confirm" type="password" required minLength={10} autoComplete="new-password" className={INPUT} />
          </Field>
        </div>
        {others.length > 0 && (
          <label className="flex items-start gap-2.5 text-sm text-ink pointer-coarse:py-2">
            <input type="checkbox" name="alone" className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]" />
            <span>
              {t("Somebody else may have been in my account")}
              <span className="mt-0.5 block note">{t("Tick this, and only the new password or a code by email opens your account from then on. These other ways in are removed: {ways}. Afterwards you can add your own again.", { ways: others.join("; ") })}</span>
            </span>
          </label>
        )}
        <ErrorText error={error} />
        {again && <Again ways={ways} />}
        {done && <Done>{done === "alone" ? t("Password changed. Everybody else is signed out, and the other ways in are removed.") : t("Password changed.")}</Done>}
        {changed !== null && google && <StillOpens google={google} password={changed} />}
        {changed !== null && passkeys.length > 0 && (
          <p role="status" className="rounded-[var(--radius-control)] border border-line bg-surface-2 p-3 text-sm text-ink-2">
            {t("These devices can still sign in here: {devices}. If one isn't yours, remove it above.", { devices: passkeys.map((k) => k.name).join("; ") })}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {hasPassword ? t("Change password") : t("Set a password")}
          </Button>
          {hasPassword && (
            <Link href="/forgot-password" className={TEXT_LINK}>
              {t("Forgot your current password?")}
            </Link>
          )}
        </div>
      </form>
    </Section>
  );
}
