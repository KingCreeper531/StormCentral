"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Siren } from "lucide-react";
import { useMutation } from "@/hooks/use-mutation";
import { emergencyNumber } from "@/lib/automod/danger";
import { HELD, type ModReason } from "@/lib/automod/reasons";
import type { PostedDto } from "@/lib/community";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";
import { errorText, sendJson } from "./moderation";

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

const quote = (words: string, t: Translator) => t("It went by: “{words}”.", { words });

/** Why the writer's own report or comment is out of sight, in one line. */
export const heldText = (item: { held?: ModReason; heldFor?: string }, t: Translator) =>
  item.held ? [t("Waiting for a moderator: only you can see this."), t(HELD[item.held]), item.heldFor && quote(item.heldFor, t)].filter(Boolean).join(" ") : null;

/** Reasons that are about the words, so writing it another way gets it up at once. */
const ABOUT_WORDS: ReadonlySet<ModReason> = new Set<ModReason>(["spam", "link", "slur", "threat", "sexual", "contact", "address", "insult"]);

const TAKEN_OUT = {
  contact: "The phone number or email address in it was taken out.",
  address: "The home address in it was taken out.",
  link: "The link in it was taken out: it goes to a site we don't know.",
} as const;

/**
 * What became of a report that didn't simply go up: it waits, or something was taken out of it. `onChange`: the one
 * that waits is deleted, and its writer is back at what they wrote.
 */
export function PostedResult({ posted, lon, onDone, onChange }: { posted: PostedDto; lon: number; onDone: () => void; onChange: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const takeBack = useMutation({
    mutationFn: () => sendJson(`/api/posts/${posted.id}`, "DELETE"),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["posts"] });
      onChange();
    },
  });
  const change = posted.held && ABOUT_WORDS.has(posted.held);
  return (
    <div className="space-y-3">
      {posted.danger && <DangerNote lon={lon} />}
      {posted.held ? (
        <>
          <p className="text-[0.9375rem] font-semibold text-ink">{t("Your report is waiting for a moderator")}</p>
          <p className="text-sm leading-relaxed break-words text-ink-2">
            {t(HELD[posted.held])} {posted.found && `${quote(posted.found, t)} `}
            {t("Only you can see it until a moderator has looked at it.")}
          </p>
          {change && <p className="text-sm leading-relaxed text-ink-2">{t("To get it up now, change those words and post it again. What you wrote is still there.")}</p>}
        </>
      ) : (
        <>
          <p className="text-[0.9375rem] font-semibold text-ink">{t("Your report is posted")}</p>
          {posted.removed?.map((what) => (
            <p key={what} className="text-sm leading-relaxed text-ink-2">
              {t(TAKEN_OUT[what])}
            </p>
          ))}
        </>
      )}
      {takeBack.error && (
        <p role="alert" className="text-sm text-ink">
          {errorText(t, (takeBack.error as Error).message)}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button variant={change ? "secondary" : "primary"} onClick={onDone}>
          {change ? t("Leave it waiting") : t("Done")}
        </Button>
        {change && (
          <Button variant="primary" onClick={() => takeBack.mutate()} disabled={takeBack.isPending}>
            {takeBack.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {t("Change it")}
          </Button>
        )}
      </div>
    </div>
  );
}
