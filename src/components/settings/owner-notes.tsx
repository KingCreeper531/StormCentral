"use client";

import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import Link from "../ui/link";
import { TEXT_LINK } from "../ui/button";

export interface OwnerNote {
  kind: string;
  /** Epoch ms. */
  at: number;
  /** Which device it was about. */
  device: string | null;
}

/** What server/owner-mail.ts tells by mail, in one line. */
function line(t: Translator, { kind, at, device }: OwnerNote): string {
  const when = new Intl.DateTimeFormat(t.locale, { dateStyle: "medium", timeStyle: "short" }).format(at);
  switch (kind) {
    case "password":
      return t("{when}: your password was changed.", { when });
    case "password alone":
      return t("{when}: your password was changed, and the other ways to sign in were removed.", { when });
    case "google":
      return t("{when}: signing in with Google was added.", { when });
    case "password and google":
      return t("{when}: your password was changed, and signing in with Google was added.", { when });
    case "no google":
      return t("{when}: signing in with Google was removed.", { when });
    case "passkey":
      return t("{when}: a device was added: {device}.", { when, device: device ?? "?" });
    case "no passkey":
      return t("{when}: a device was removed: {device}.", { when, device: device ?? "?" });
    default:
      return t("{when}: how you sign in was changed.", { when });
  }
}

/** Settings → Account: changes to how the account is opened that no mail could be sent about yet. */
export function OwnerNotes({ notes }: { notes: OwnerNote[] }) {
  const t = useT();
  if (!notes.length) return null;
  return (
    // The page takes the space above its first part away: from this frame, not from the box.
    <div className="pb-4">
      <div role="status" className="rounded-[var(--radius-control)] border border-line bg-surface-2 p-3 text-sm text-ink-2">
        <p className="font-medium text-ink">{t("Changes to your account we couldn't email you about yet")}</p>
        <ul className="mt-1 space-y-0.5">
          {notes.map((n) => (
            <li key={n.kind}>{line(t, n)}</li>
          ))}
        </ul>
        <p className="mt-1">
          {t("If one of them wasn't you, set a new password right away.")}{" "}
          <Link href="/forgot-password" className={TEXT_LINK}>
            {t("Reset your password")}
          </Link>
        </p>
      </div>
    </div>
  );
}
