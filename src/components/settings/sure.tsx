"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { Field, INPUT } from "../community/field";
import { errorText } from "../community/moderation";
import { Button } from "../ui/button";
import { Again } from "./again";
import type { Ways } from "./google-panel";

/** Shows that it's them, and does one thing about how the account is opened. */
export function Sure({ ways, go, act, danger, note, close }: { ways: Ways; go: string; /** What else it does. */ note?: string; act: (password?: string) => Promise<unknown>; danger?: boolean; close?: () => void }) {
  const t = useT();
  const uid = useId();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; again: boolean } | null>(null);
  return (
    <form
      className="space-y-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        setError(null);
        setBusy(true);
        act(ways.password ? String(new FormData(form).get("password") ?? "") : undefined)
          .then(() => (form.reset(), qc.invalidateQueries({ queryKey: ["account"] })))
          .catch((err: Error & { wrong?: { again?: boolean } }) => setError({ message: err.message, again: !!err.wrong?.again }))
          .finally(() => setBusy(false));
      }}
    >
      {ways.password && (
        <Field id={uid} label={t("Current password")}>
          <input id={uid} name="password" type="password" required autoComplete="current-password" className={INPUT} />
        </Field>
      )}
      {note && <p className="note">{note}</p>}
      {error && (
        <p role="alert" className="rounded-[var(--radius-control)] border border-nogo/30 bg-nogo/10 px-3 py-2 note">
          {errorText(t, error.message)}
        </p>
      )}
      {error?.again && <Again ways={ways} />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={danger ? "danger" : undefined} disabled={busy}>
          {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {go}
        </Button>
        {close && (
          <Button variant="ghost" onClick={close}>
            {t("Cancel")}
          </Button>
        )}
      </div>
    </form>
  );
}
