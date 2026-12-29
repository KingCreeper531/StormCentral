"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { Field, INPUT } from "../community/field";
import { useServerWays } from "../community/google";
import { errorText } from "../community/moderation";
import { addDevice, deviceWords, useDevice } from "../community/passkey";
import { Button } from "../ui/button";
import { Section } from "../ui/section";
import { Again } from "./again";
import type { Ways } from "./google-panel";

/** Shows that it's them, and does one thing: adds this device, or takes one away. */
function Sure({ ways, go, act, danger, note, close }: { ways: Ways; go: string; /** What else it does. */ note?: string; act: (password?: string) => Promise<unknown>; danger?: boolean; close?: () => void }) {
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

/** Settings → Account: the devices that open this account with a face, finger or PIN. */
export function DevicesPanel({ ways }: { ways: Ways }) {
  const t = useT();
  const can = useDevice(useServerWays()?.passkeys);
  const [open, setOpen] = useState<string | null>(null);
  if (!ways.passkeys.length && !can) return null;
  const day = (ms: number) => new Intl.DateTimeFormat(t.locale, { dateStyle: "medium" }).format(ms);
  return (
    <Section title={t("Face ID, fingerprint or PIN")} subtitle={t("Sign in the way you unlock your device")}>
      <div className="space-y-4">
        {ways.passkeys.length > 0 && (
          <ul className="-mt-2 divide-y divide-line">
            {ways.passkeys.map((k) => (
              <li key={k.id} className="space-y-3 py-2">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-ink">{k.name}</p>
                    <p className="note">{t("Added {date}, last used {day}", { date: day(k.since), day: day(k.used) })}</p>
                  </div>
                  {open !== k.id && (
                    <Button size="sm" aria-label={t("Remove {name}", { name: k.name })} onClick={() => setOpen(k.id)}>
                      {t("Remove")}
                    </Button>
                  )}
                </div>
                {open === k.id && <Sure ways={ways} danger note={t("Anyone still signed in elsewhere is signed out.")} go={t("Remove")} close={() => setOpen(null)} act={(password) => removeDevice(k.id, password)} />}
              </li>
            ))}
          </ul>
        )}
        {ways.passkeys.length > 0 && (
          <p className="note">
            {ways.password ? t("Lost a phone? Remove it here.") : t("Lost this device? Sign in with a code by email, then remove it here.")} {t("Devices that share your Apple or Google account may be able to use it too.")}
          </p>
        )}
        {can && !ways.paused && open !== "new" && <Button onClick={() => setOpen("new")}>{t("Add this device")}</Button>}
        {can && !ways.paused && open === "new" && <Sure ways={ways} go={deviceWords(t)} close={() => setOpen(null)} act={(password) => addDevice("own", { password }).then(() => setOpen(null))} />}
      </div>
    </Section>
  );
}

async function removeDevice(id: string, password?: string) {
  const res = await fetch("/api/auth/passkey/own", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, password }) });
  const data = (await res.json().catch(() => ({}))) as { error?: string; again?: boolean };
  if (!res.ok) throw Object.assign(new Error(data.error ?? "Something went wrong. Try again."), { wrong: data });
}
