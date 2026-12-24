"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { qk, useSession } from "@/hooks/queries";
import { useT } from "@/lib/i18n/use-t";
import { COMMUNITY_ENABLED, CONTACT_EMAIL } from "@/lib/platform";
import { Field, INPUT } from "../community/auth-form";
import { Button, buttonClass } from "../ui/button";
import { PAGE_TITLE, Section } from "../ui/section";

export async function send(url: string, init: RequestInit): Promise<unknown> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(data.error ?? "Something went wrong");
  return data;
}

/** Asks for the password, then deletes the account and everything it posted. */
export function DeleteAccountPanel() {
  const uid = useId();
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useT();
  return (
    <Section title={t("Delete account")} subtitle={t("Removes your account, reports, photos and comments for good")}>
      {!open ? (
        <Button variant="danger" onClick={() => setOpen(true)}>
          <Trash2 className="size-4" aria-hidden />
          {t("Delete my account")}
        </Button>
      ) : (
        <form
          className="space-y-3"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const password = String(new FormData(e.currentTarget).get("password") ?? "");
            setError(null);
            setBusy(true);
            void send("/api/account", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) })
              .then(async () => {
                await qc.invalidateQueries({ queryKey: qk.session });
                await qc.invalidateQueries({ queryKey: ["posts"] });
                router.push("/");
              })
              .catch((err: Error) => setError(err.message))
              .finally(() => setBusy(false));
          }}
        >
          <Field id={`${uid}-pw`} label={t("Type your password to confirm")}>
            <input id={`${uid}-pw`} name="password" type="password" required autoComplete="current-password" className={INPUT} />
          </Field>
          {error && (
            <p role="alert" className="rounded-[var(--radius-control)] border border-nogo/30 bg-nogo/10 px-3 py-2 note">
              {t(error)}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" variant="danger" disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {t("Delete forever")}
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              {t("Cancel")}
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
}

const P = "text-sm leading-[1.3125rem] text-ink-2";
const UL = "list-disc space-y-1 pl-4 text-sm leading-relaxed text-ink-2 marker:text-ink-3";

/** The public page about deleting an account: here when signed in, or by email for someone who can't sign in. */
export function DeleteAccountHelp() {
  const t = useT();
  const session = useSession();
  const [write = "", after = ""] = t(
    "Write to {email} from the account's email address with its username, and we'll delete it. You don't need the app for this.",
  ).split("{email}");
  return (
    <>
      <header className="page-section space-y-2 pt-0">
        <h1 className={PAGE_TITLE}>{t("Delete your Storm Central account")}</h1>
        <p className={P}>
          {t("In the app: open Settings → Account, choose Delete my account and type your password. It happens right away and can't be undone.")}
        </p>
      </header>
      {session.data ? (
        <DeleteAccountPanel />
      ) : (
        COMMUNITY_ENABLED && (
          <Section title={t("Delete it here")} subtitle={t("Sign in, and the button appears on this page.")}>
            <Link href={`/login?next=${encodeURIComponent("/delete-account")}`} className={buttonClass("primary")}>
              {t("Sign in")}
            </Link>
          </Section>
        )
      )}
      <Section title={t("If you can't sign in")}>
        <p className={P}>
          {write}
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-accent underline-offset-2 hover:underline">
            {CONTACT_EMAIL}
          </a>
          {after}
        </p>
      </Section>
      <Section title={t("What is deleted")}>
        <ul className={UL}>
          <li>{t("Your username, email address, password, name, bio and profile picture.")}</li>
          <li>{t("Your reports with their photos and places, your comments, and your confirmations of other reports.")}</li>
          <li>{t("Settings and places synced to the account, your shared position and stream link, blocks, and the reports you sent to moderators.")}</li>
        </ul>
      </Section>
      <Section title={t("What stays for a while, or somewhere else")}>
        <ul className={UL}>
          <li>{t("Encrypted backups of the database keep a copy for up to 30 days, then they are deleted too.")}</li>
          <li>{t("A report you also sent to NOAA's mPING stays there. It never had your name or account.")}</li>
          <li>{t("Settings and places on your own device stay until you clear them or uninstall the app.")}</li>
        </ul>
      </Section>
      <Section title={t("Without deleting the account")}>
        <p className={P}>{t("You can delete a single report or comment from its ⋯ menu, and remove synced settings in Settings → Account.")}</p>
      </Section>
    </>
  );
}
