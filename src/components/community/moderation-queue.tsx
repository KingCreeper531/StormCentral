"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, EyeOff, Loader2, MapPin, ShieldX, UserX } from "lucide-react";
import Link from "@/components/ui/link";
import { useMutation } from "@/hooks/use-mutation";
import { getJson } from "@/lib/api/http";
import { MOD_REASON_LABELS } from "@/lib/automod/reasons";
import { CATEGORIES, type ModerationAction, type ModerationDto, type QueueItemDto } from "@/lib/community";
import { FLAG_REASONS, SUSPENSION_DAYS, suspensionText } from "@/lib/community-more";
import { isGenericPlace, SEVERITY_LABELS } from "@/lib/spotter-rank";
import { useT } from "@/lib/i18n/use-t";
import { checkReasons } from "@/lib/report-check-text";
import { timeAgo } from "@/lib/time";
import { useFormat } from "@/hooks/use-format";
import { useNow } from "@/hooks/use-now";
import { Button } from "../ui/button";
import { ErrorNote, Skeleton } from "../ui/misc";
import { EmptyState } from "../ui/empty-state";
import { Avatar } from "../ui/misc";
import { Section } from "../ui/section";
import { errorText, sendJson } from "./moderation";

/** "Weather report", not "Report": that key is the verb (Reportar). */
const KIND = { post: "Weather report", comment: "Comment", user: "Account" } as const;

/** What a report was posted as, how bad, and where, with the radar there one press away. */
function WhatAndWhere({ report: r }: { report: NonNullable<QueueItemDto["report"]> }) {
  const t = useT();
  const severity = SEVERITY_LABELS[r.severity];
  const spot = `${r.lat.toFixed(2)}, ${r.lon.toFixed(2)}`;
  const place = isGenericPlace(r.place) ? spot : r.place!;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-ink-2">
      <span>
        <span className="font-semibold text-ink">{t((CATEGORIES[r.category] ?? CATEGORIES.observation).label)}</span>
        {r.severity > 0 && severity && `, ${t(severity).toLowerCase()}`}. {place}
      </span>
      <Link href={`/?${new URLSearchParams({ mode: "severe", lat: r.lat.toFixed(4), lon: r.lon.toFixed(4), name: place })}`} className="inline-flex items-center gap-1 text-accent hover:underline pointer-coarse:py-3">
        <MapPin className="size-3.5" aria-hidden />
        {t("Open radar")}
      </Link>
    </p>
  );
}

/** Do something as a moderator, and look at everything it changes again. */
function useModerate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: ModerationAction) => sendJson("/api/moderation", "POST", a),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ["moderation"] }), qc.invalidateQueries({ queryKey: ["posts"] })]),
  });
}

function QueueItem({ item, now }: { item: QueueItemDto; now: number }) {
  const t = useT();
  const { units } = useFormat();
  const act = useModerate();
  const a = item.author!;
  const reasons = Object.entries(
    item.flags.reduce<Record<string, number>>((acc, f) => ((acc[f.reason] = (acc[f.reason] ?? 0) + 1), acc), {}),
  ).sort((x, y) => y[1] - x[1]);
  const busy = act.isPending;
  const auto = item.auto ?? [];
  const since = { time: timeAgo(item.firstFlaggedAt, now, t) };

  return (
    <article className="space-y-3 py-4 first:pt-0 last:pb-0" aria-label={t("{kind} by {name}", { kind: t(KIND[item.type]), name: a.displayName })}>
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 note">
        <span className="rounded-[4px] border border-line px-1.5 py-px text-[0.78125rem] font-medium text-ink-2">{t(KIND[item.type])}</span>
        <span>
          {item.flags.length
            ? t.plural(item.flags.length, "{n} report, first {time}", "{n} reports, first {time}", since)
            : item.hidden
              ? t("Held by the auto mod {time}", since)
              : auto[0]?.reason === "misfit"
                ? t("Sent by the info checker {time}", since)
                : t("Sent by the auto mod {time}", since)}
        </span>
        {item.hidden && (
          <span className="inline-flex items-center gap-1 text-ink-2">
            <EyeOff className="size-3.5" aria-hidden />
            {t("Hidden until reviewed")}
          </span>
        )}
      </header>

      <div className="flex items-start gap-3">
        <Avatar name={a.displayName} hue={a.avatarHue} src={a.avatarUrl} size={32} />
        <div className="min-w-0 flex-1">
          <p className="text-sm">
            <Link href={`/u/${a.username}`} className="font-semibold text-ink hover:underline">
              {a.displayName}
            </Link>{" "}
            <span className="text-ink-2">@{a.username}</span>
            {item.createdAt != null && item.type !== "user" && <span className="note">, {t("posted {time}", { time: timeAgo(item.createdAt, now, t) })}</span>}
          </p>
          {a.suspendedUntil != null && <p className="text-[0.84375rem] text-nogo">{suspensionText(a.suspendedUntil, t)}</p>}
          {item.report && <WhatAndWhere report={item.report} />}
          {item.body ? (
            <p className="mt-1 text-sm leading-relaxed break-words whitespace-pre-wrap text-ink">{item.body}</p>
          ) : (
            item.type === "user" && <p className="mt-1 text-sm text-ink-2">{t("No bio.")}</p>
          )}
          {item.image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.image} alt={t("Attached image")} loading="lazy" className="mt-2 max-h-72 rounded-[var(--radius-control)] border border-line object-contain" />
          )}
        </div>
      </div>

      <div className="space-y-1.5 rounded-[var(--radius-control)] bg-surface-2 px-3 py-2 text-sm">
        {auto.map((h) => (
          <p key={h.reason} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-ink-2">
            <span className="inline-flex items-center gap-1 text-ink">
              <Bot className="size-3.5 shrink-0" aria-hidden />
              {h.reason === "misfit" ? t("Info checker") : t("Auto mod")}:
            </span>
            {h.reason === "misfit" && item.check ? checkReasons({ ...item.check, level: "unconfirmed" }, t, units).join(", ") : t(MOD_REASON_LABELS[h.reason])}
            {h.found && <span className="min-w-0 note break-words">“{h.found}”</span>}
          </p>
        ))}
        {reasons.length > 0 && <p className="text-ink-2">{reasons.map(([r, n]) => `${t(FLAG_REASONS[r as keyof typeof FLAG_REASONS])}${n > 1 ? ` (${n})` : ""}`).join(", ")}</p>}
        {item.flags.some((f) => f.details) && (
          <ul className="space-y-1">
            {item.flags
              .filter((f) => f.details)
              .map((f, i) => (
                <li key={i} className="note">
                  <span className="text-ink-2">@{f.reporter}:</span> {f.details}
                </li>
              ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => act.mutate({ action: "keep", type: item.type, id: item.id })} disabled={busy}>
          <Check className="size-4" aria-hidden />
          {item.type === "user" ? t("Dismiss") : item.hidden && !item.flags.length ? t("Let through") : t("Keep")}
        </Button>
        {item.type !== "user" && (
          <Button
            size="sm"
            variant="danger"
            onClick={() =>
              confirm(item.type === "post" ? t("Delete this report for everyone?") : t("Delete this comment for everyone?")) &&
              act.mutate({ action: "remove", type: item.type as "post" | "comment", id: item.id })
            }
            disabled={busy}
          >
            <ShieldX className="size-4" aria-hidden />
            {t("Remove")}
          </Button>
        )}
        {a.suspendedUntil != null ? (
          <Button size="sm" variant="ghost" onClick={() => act.mutate({ action: "unsuspend", username: a.username })} disabled={busy}>
            {t("Lift suspension")}
          </Button>
        ) : (
          <label className="inline-flex items-center gap-1.5 text-sm text-ink-2">
            <UserX className="size-4 text-ink-2" aria-hidden />
            <span className="sr-only sm:not-sr-only">{t("Suspend")}</span>
            <select
              aria-label={t("Suspend {name}", { name: a.displayName })}
              value=""
              disabled={busy}
              onChange={(e) => {
                const days = Number(e.target.value) as 1 | 7 | 30 | 0;
                const name = a.displayName;
                const question =
                  days === 0
                    ? t("Suspend {name} permanently? Their reports and comments are hidden while suspended.", { name })
                    : t.plural(
                        days,
                        "Suspend {name} for {n} day? Their reports and comments are hidden while suspended.",
                        "Suspend {name} for {n} days? Their reports and comments are hidden while suspended.",
                        { name },
                      );
                if (confirm(question))
                  act.mutate({ action: "suspend", username: a.username, days });
              }}
              className="h-8 rounded-[var(--radius-control)] border border-line bg-surface-2 px-2 text-sm text-ink pointer-coarse:h-11"
            >
              <option value="" disabled>
                {t("Choose…")}
              </option>
              {SUSPENSION_DAYS.map((d) => (
                <option key={d} value={d}>
                  {d === 0 ? t("Permanently") : t.plural(d, "{n} day", "{n} days")}
                </option>
              ))}
            </select>
          </label>
        )}
        {busy && <Loader2 className="size-4 animate-spin text-ink-2" aria-hidden />}
      </div>
      {act.error && (
        <p role="alert" className="note">
          {errorText(t, (act.error as Error).message)}
        </p>
      )}
      {!!item.more && <p className="note">{t.plural(item.more, "{n} more from this account is waiting. It shows up as you go.", "{n} more from this account are waiting. They show up as you go.")}</p>}
    </article>
  );
}

const useModeration = () =>
  useQuery({
    queryKey: ["moderation"],
    queryFn: ({ signal }) => getJson<ModerationDto>("/api/moderation", { signal }),
    refetchInterval: 60_000,
  });

/** Accounts suspended now, each with a way back. Suspending one closes its reports, so it isn't in the queue any more. */
export function SuspendedAccounts() {
  const t = useT();
  const accounts = useModeration().data?.suspended;
  const lift = useModerate();
  if (!accounts?.length) return null;
  return (
    <Section title={t("Suspended accounts")} subtitle={t("Their reports and comments are hidden while suspended.")}>
      <ul className="divide-y divide-line">
        {accounts.map((a) => (
          <li key={a.username} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
            <Avatar name={a.displayName} hue={a.avatarHue} src={a.avatarUrl} size={32} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">
                <Link href={`/u/${a.username}`} className="font-semibold text-ink hover:underline">
                  {a.displayName}
                </Link>{" "}
                <span className="text-ink-2">@{a.username}</span>
              </p>
              <p className="note">{suspensionText(a.suspendedUntil, t)}</p>
            </div>
            <Button
              size="sm"
              aria-label={t("Lift suspension: {name}", { name: a.displayName })}
              disabled={lift.isPending}
              onClick={() => lift.mutate({ action: "unsuspend", username: a.username })}
            >
              {t("Lift suspension")}
            </Button>
          </li>
        ))}
      </ul>
      {lift.error && (
        <p role="alert" className="mt-2 text-[0.84375rem] text-nogo">
          {errorText(t, lift.error.message)}
        </p>
      )}
    </Section>
  );
}

/** Everything people reported or the auto mod held, with the actions a moderator can take. */
export function ModerationQueue() {
  const t = useT();
  const now = useNow(60_000);
  const queue = useModeration();
  if (queue.isPending)
    return (
      <div className="page-section space-y-3" aria-busy="true">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    );
  if (queue.error)
    return (
      <div className="page-section">
        <ErrorNote error={queue.error} what="the moderation queue" />
      </div>
    );
  const { items = [], waiting = 0 } = queue.data ?? {};
  if (!items.length)
    return (
      <div className="page-section">
        <EmptyState title={t("Nothing to review")}>
          <p>{t("What people report and what the auto mod holds shows up here.")}</p>
        </EmptyState>
      </div>
    );
  return (
    <section className="page-section divide-y divide-line" aria-label={t("Moderation queue")}>
      {items.map((item) => (
        <QueueItem key={`${item.type}:${item.id}`} item={item} now={now} />
      ))}
      {waiting > 0 && <p className="note pt-4">{t.plural(waiting, "{n} more is waiting besides these.", "{n} more are waiting besides these.")}</p>}
    </section>
  );
}
