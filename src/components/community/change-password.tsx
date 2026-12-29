"use client";

import { CheckCircle2, Loader2 } from "lucide-react";
import Link from "@/components/ui/link";
import { useId, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { Button, TEXT_LINK } from "../ui/button";
import { Section } from "../ui/section";
import { Field, INPUT } from "./field";
import { errorText } from "./moderation";

async function post(url: string, body: unknown): Promise<void> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong. Try again.");
}

function useSubmit() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setPending(true);
    try {
      await fn();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPending(false);
    }
  };
  return { error, setError, pending, run };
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

/** Settings → Account: change password while signed in. */
export function ChangePasswordPanel() {
  const t = useT();
  const uid = useId();
  const { error, setError, pending, run } = useSubmit();
  const [done, setDone] = useState(false);
  return (
    <Section title={t("Password")} subtitle={t("Changing it signs you out on your other devices")}>
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          const password = String(f.get("password") ?? "");
          if (password !== String(f.get("confirm") ?? "")) return setError("The two new passwords don't match");
          setDone(false);
          void run(async () => {
            await post("/api/auth/password", { current: String(f.get("current") ?? ""), password });
            form.reset();
            setDone(true);
          });
        }}
      >
        <Field id={`${uid}-current`} label={t("Current password")}>
          <input id={`${uid}-current`} name="current" type="password" required autoComplete="current-password" className={INPUT} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={`${uid}-password`} label={t("New password")} hint={t("At least 10 characters.")}>
            <input id={`${uid}-password`} name="password" type="password" required minLength={10} autoComplete="new-password" className={INPUT} />
          </Field>
          <Field id={`${uid}-confirm`} label={t("Type it again")}>
            <input id={`${uid}-confirm`} name="confirm" type="password" required minLength={10} autoComplete="new-password" className={INPUT} />
          </Field>
        </div>
        <ErrorText error={error} />
        {done && <Done>{t("Password changed.")}</Done>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {t("Change password")}
          </Button>
          <Link href="/forgot-password" className={TEXT_LINK}>
            {t("Forgot your current password?")}
          </Link>
        </div>
      </form>
    </Section>
  );
}
