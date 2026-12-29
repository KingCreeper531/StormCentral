"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { Button } from "../ui/button";
import { Section } from "../ui/section";
import type { Ways } from "./google-panel";
import { Sure } from "./sure";

async function signOutOthers(password?: string) {
  const res = await fetch("/api/auth/logout/others", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
  const data = (await res.json().catch(() => ({}))) as { error?: string; again?: boolean };
  if (!res.ok) throw Object.assign(new Error(data.error ?? "Something went wrong. Try again."), { wrong: data });
}

/** Settings → Account: for a lost phone, or a computer somebody else uses now. */
export function ElsewherePanel({ ways }: { ways: Ways }) {
  const t = useT();
  const [step, setStep] = useState<"button" | "sure" | "done">("button");
  return (
    <Section title={t("Your other devices")} subtitle={t("For a lost phone, or a computer you no longer use")}>
      {step === "sure" ? (
        <Sure
          ways={ways}
          go={t("Sign out everywhere else")}
          note={[
            t("You stay signed in here. Every other device and browser has to sign in again."),
            ways.password && t("If somebody may know your password, change it instead: that signs them out too."),
            ways.passkeys.length > 0 && t("If you've lost a phone, also remove it above, if it's listed there."),
          ]
            .filter(Boolean)
            .join(" ")}
          close={() => setStep("button")}
          act={(password) => signOutOthers(password).then(() => setStep("done"))}
        />
      ) : (
        <div className="space-y-3">
          {step === "done" && (
            <p role="status" className="note">
              {t("Done. You're signed in only here now.")}
            </p>
          )}
          <Button onClick={() => setStep("sure")}>{t("Sign out everywhere else")}</Button>
        </div>
      )}
    </Section>
  );
}
