"use client";

import { Siren } from "lucide-react";
import { emergencyNumber } from "@/lib/automod/danger";
import { HELD, type ModReason } from "@/lib/automod/reasons";
import type { PostedDto } from "@/lib/community";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";

/** Shown to someone whose words sound as if they, or someone with them, are in danger. */
export function DangerNote({ lon, className }: { lon: number; className?: string }) {
  const t = useT();
  const number = emergencyNumber(lon);
  const [before, after = ""] = t("In danger? Call {number} or your local emergency number now. Nobody here can send help.").split("{number}");
  return (
    <p role="status" className={cn("flex items-start gap-2 rounded-[var(--radius-control)] border border-nogo/40 bg-nogo/10 px-3 py-2 text-sm text-ink", className)}>
      <Siren className="mt-0.5 size-4 shrink-0 text-nogo" aria-hidden />
      <span>
        {before}
        <a href={`tel:${number}`} className="font-semibold underline underline-offset-2 pointer-coarse:-my-3 pointer-coarse:py-3">
          {number}
        </a>
        {after}
      </span>
    </p>
  );
}

/** Reasons that are about the words, so writing it again without them gets it up at once. */
const ABOUT_WORDS: ReadonlySet<ModReason> = new Set<ModReason>(["spam", "link", "slur", "threat", "sexual", "contact", "address", "insult"]);

/** What became of a report that didn't simply go up: it waits, or something was taken out of it. */
export function PostedResult({ posted, lon, onDone }: { posted: PostedDto; lon: number; onDone: () => void }) {
  const t = useT();
  return (
    <div className="space-y-3">
      {posted.danger && <DangerNote lon={lon} />}
      {posted.held ? (
        <>
          <p className="text-[15px] font-semibold text-ink">{t("Your report is waiting for a moderator")}</p>
          <p className="text-sm leading-relaxed text-ink-2">
            {t(HELD[posted.held])} {t("Only you can see it until a moderator has looked at it.")}
          </p>
          {ABOUT_WORDS.has(posted.held) && <p className="text-sm leading-relaxed text-ink-2">{t("To post it right away, delete it and write it again without that.")}</p>}
        </>
      ) : (
        <>
          <p className="text-[15px] font-semibold text-ink">{t("Your report is posted")}</p>
          {posted.removed && (
            <p className="text-sm leading-relaxed text-ink-2">
              {posted.removed === "contact" ? t("The phone number or email address in it was taken out.") : t("The home address in it was taken out.")}
            </p>
          )}
        </>
      )}
      <div className="flex justify-end pt-1">
        <Button variant="primary" onClick={onDone}>
          {t("Done")}
        </Button>
      </div>
    </div>
  );
}
