"use client";

import { useState } from "react";
import { currentLang, useT } from "@/lib/i18n/use-t";
import { useServerWays } from "../community/google";
import { addDevice, deviceWords, useDevice } from "../community/passkey";
import { Button } from "../ui/button";
import { Section } from "../ui/section";
import type { Ways } from "./google-panel";
import { Sure } from "./sure";

/** Settings → Account: the devices that open this account with a face, finger or PIN. */
export function DevicesPanel({ ways }: { ways: Ways }) {
  const t = useT();
  const server = useServerWays();
  const can = useDevice(server?.passkeys);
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
                {open === k.id && <Sure ways={ways} danger note={t("This also signs you out on all your other devices.")} go={t("Remove")} close={() => setOpen(null)} act={(password) => removeDevice(k.id, password)} />}
              </li>
            ))}
          </ul>
        )}
        {ways.passkeys.length > 0 && (
          <p className="note">
            {ways.password || !server?.code ? t("Lost a phone? Remove it here.") : t("If you lose a device, sign in on another one with a code by email and remove it here.")} {t("Devices that share your Apple or Google account may be able to use it too.")}
          </p>
        )}
        {can && !ways.paused && open !== "new" && <Button onClick={() => setOpen("new")}>{t("Add this device")}</Button>}
        {can && !ways.paused && open === "new" && <Sure ways={ways} go={deviceWords(t)} close={() => setOpen(null)} act={(password) => addDevice("own", { password }).then(() => setOpen(null))} />}
      </div>
    </Section>
  );
}

async function removeDevice(id: string, password?: string) {
  const res = await fetch("/api/auth/passkey/own", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, password, lang: currentLang() }) });
  const data = (await res.json().catch(() => ({}))) as { error?: string; again?: boolean };
  if (!res.ok) throw Object.assign(new Error(data.error ?? "Something went wrong. Try again."), { wrong: data });
}
