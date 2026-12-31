"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { useNow } from "@/hooks/use-now";
import { getJson } from "@/lib/api/http";
import { isModReason, MOD_REASON_LABELS } from "@/lib/automod/reasons";
import { useT } from "@/lib/i18n/use-t";
import type { IssueAction, IssueKind, IssueState, QueuedIssueDto } from "@/lib/issues";
import { timeAgo } from "@/lib/time";
import { Button } from "../ui/button";
import { ErrorNote, Skeleton } from "../ui/misc";
import { Section } from "../ui/section";
import { errorText, sendJson } from "./moderation";

const KIND: Record<IssueKind, string> = { bug: "Something doesn't work", warning: "A warning was wrong or missing", idea: "An idea", security: "A security problem" };
const STATE: Record<IssueState, string> = { open: "Still open", working: "Being worked on", fixed: "Fixed", closed: "Closed without a change" };
const FIELD = "w-full rounded-[var(--radius-control)] border border-line bg-surface-2 px-2.5 py-2 text-sm text-ink";

function useAct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (a: IssueAction) => sendJson("/api/moderation/issues", "POST", a),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["moderation-issues"] }),
  });
}

/** What a stranger typed: as text, with its lines. Nothing in it becomes a link. */
const Typed = ({ children }: { children: string }) => <p className="text-sm break-words whitespace-pre-wrap text-ink">{children}</p>;

function Issue({ issue: i, now }: { issue: QueuedIssueDto; now: number }) {
  const t = useT();
  const uid = useId();
  const act = useAct();
  const [title, setTitle] = useState(i.title);
  const [reply, setReply] = useState("");
  const [fixedIn, setFixedIn] = useState(i.fixedIn ?? "");
  const busy = act.isPending;
  const facts = [i.place && `${t("Where it was")}: ${i.place}`, i.happened && `${t("When it was")}: ${i.happened}`, i.device, i.same > 0 && t.plural(i.same, "{n} other says it happens to them too", "{n} others say it happens to them too")].filter(Boolean);
  const standing = i.refused ? t("Refused. It's deleted for good after 30 days.") : i.private ? t("Only moderators can read this, and it can't be made public.") : i.shown ? t("Everybody can read this.") : t("Waiting: nobody else can read this yet.");
  return (
    <details className="group py-3" open={!i.shown && !i.refused && i.state === "open"}>
      <summary className="cursor-pointer py-1 text-sm">
        <span className="font-semibold text-ink">{i.title}</span>{" "}
        <span className="note">
          {t(KIND[i.kind])}, {t(STATE[i.state]).toLowerCase()}, {timeAgo(i.changedAt, now, t)}
        </span>
      </summary>
      <div className="space-y-3 pt-2">
        <p className="note">{standing}</p>
        {i.auto && isModReason(i.auto) && <p className="note">{t("Auto mod: {reason}", { reason: t(MOD_REASON_LABELS[i.auto]) })}</p>}
        <Typed>{i.body}</Typed>
        {i.expected && (
          <div>
            <p className="note">{t("What they expected")}</p>
            <Typed>{i.expected}</Typed>
          </div>
        )}
        {facts.length > 0 && (
          <ul className="space-y-0.5 text-sm break-words text-ink-2">
            {facts.map((f) => (
              <li key={String(f)}>{f}</li>
            ))}
          </ul>
        )}
        {i.pictures.length > 0 && (
          <ul className="flex flex-wrap gap-3">
            {i.pictures.map((p) => (
              <li key={p.id} className="space-y-1.5">
                <a href={`/api/issues/pictures/${p.id}`} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element -- our own route, for moderators only until it's let through */}
                  <img src={`/api/issues/pictures/${p.id}`} alt={t("Picture sent with this report")} width={p.width ?? undefined} height={p.height ?? undefined} loading="lazy" className="h-40 w-auto max-w-full rounded-[var(--radius-control)] border border-line object-contain" />
                </a>
                <div className="flex gap-1.5">
                  {!i.private && (
                    <Button size="sm" disabled={busy} onClick={() => act.mutate({ action: "part", what: "picture", part: p.id, do: p.shown ? "hide" : "show" })}>
                      {p.shown ? t("Hide picture") : t("Let picture through")}
                    </Button>
                  )}
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => confirm(t("Delete this picture for good?")) && act.mutate({ action: "part", what: "picture", part: p.id, do: "delete" })}>
                    {t("Delete")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {i.replies.length > 0 && (
          <ol className="space-y-3 border-l-2 border-line pl-3">
            {i.replies.map((r) => (
              <li key={r.id} className="space-y-1">
                <p className="note">
                  {r.ours ? t("Our answer") : t("Who reported it")}, {timeAgo(r.createdAt, now, t)}
                  {!r.shown && !i.private && `. ${t("Waiting")}`}
                </p>
                <Typed>{r.body}</Typed>
                <div className="flex gap-1.5">
                  {!i.private && !r.ours && (
                    <Button size="sm" disabled={busy} onClick={() => act.mutate({ action: "part", what: "answer", part: r.id, do: r.shown ? "hide" : "show" })}>
                      {r.shown ? t("Hide") : t("Let through")}
                    </Button>
                  )}
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => confirm(t("Delete this answer for good?")) && act.mutate({ action: "part", what: "answer", part: r.id, do: "delete" })}>
                    {t("Delete")}
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}

        {!i.refused && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (reply.trim().length > 1) act.mutate({ action: "answer", id: i.id, body: reply }, { onSuccess: () => setReply("") });
            }}
          >
            <label className="note block" htmlFor={`${uid}-reply`}>
              {i.shown && !i.private ? t("Your answer. Everybody can read it.") : t("Your answer. Only who reported it can read it for now.")}
            </label>
            <textarea id={`${uid}-reply`} className={FIELD} rows={3} maxLength={2000} value={reply} onChange={(e) => setReply(e.target.value)} />
            <Button size="sm" type="submit" variant="primary" disabled={busy || reply.trim().length < 2}>
              {t("Send answer")}
            </Button>
          </form>
        )}
        {!i.refused && !i.private && !i.shown && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              act.mutate({ action: "show", id: i.id, title });
            }}
          >
            <label className="note block" htmlFor={`${uid}-title`}>
              {t("Its name in the public list")}
            </label>
            <input id={`${uid}-title`} className={FIELD} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
            <Button size="sm" type="submit" variant="primary" disabled={busy || title.trim().length < 3}>
              {t("Let everybody read it")}
            </Button>
          </form>
        )}

        {!i.refused && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="note">
              {t("How far it is")}
              <select className="mt-1 block h-8 rounded-[var(--radius-control)] border border-line bg-surface-2 px-2 text-sm text-ink pointer-coarse:h-11" value={i.state} disabled={busy} onChange={(e) => act.mutate({ action: "state", id: i.id, state: e.target.value as IssueState, fixedIn: fixedIn || undefined })}>
                {(Object.keys(STATE) as IssueState[]).map((s) => (
                  <option key={s} value={s}>
                    {t(STATE[s])}
                  </option>
                ))}
              </select>
            </label>
            <label className="note">
              {t("Fixed in version")}
              <input className="mt-1 block h-8 w-28 rounded-[var(--radius-control)] border border-line bg-surface-2 px-2 text-sm text-ink pointer-coarse:h-11" maxLength={40} value={fixedIn} onChange={(e) => setFixedIn(e.target.value)} />
            </label>
            {i.state === "fixed" && fixedIn !== (i.fixedIn ?? "") && (
              <Button size="sm" disabled={busy} onClick={() => act.mutate({ action: "state", id: i.id, state: "fixed", fixedIn: fixedIn || undefined })}>
                {t("Save")}
              </Button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {i.shown && !i.private && (
            <Button size="sm" disabled={busy} onClick={() => act.mutate({ action: "hide", id: i.id })}>
              {t("Hide from everybody")}
            </Button>
          )}
          {!i.private && !i.refused && (
            <Button size="sm" disabled={busy} onClick={() => confirm(t("Keep this report private for good? It's for security problems and for warnings.")) && act.mutate({ action: "private", id: i.id, kind: "security" })}>
              {t("It's a security problem")}
            </Button>
          )}
          {i.refused ? (
            <Button size="sm" disabled={busy} onClick={() => act.mutate({ action: "restore", id: i.id })}>
              {t("Bring it back")}
            </Button>
          ) : (
            <Button size="sm" variant="danger" disabled={busy} onClick={() => act.mutate({ action: "refuse", id: i.id })}>
              {t("Refuse")}
            </Button>
          )}
          <Button size="sm" variant="danger" disabled={busy} onClick={() => confirm(t("Delete this report with its pictures and answers for good?")) && act.mutate({ action: "delete", id: i.id })}>
            {t("Delete for good")}
          </Button>
          {busy && <Loader2 className="size-4 animate-spin text-ink-2" aria-hidden />}
        </div>
        {act.error && (
          <p role="alert" className="text-[0.84375rem] text-nogo">
            {errorText(t, (act.error as Error).message)}
          </p>
        )}
      </div>
    </details>
  );
}

/** What people wrote on the website's Reports page (lib/issues): wrong or missing warnings first, then what nobody has read. */
export function IssuesPanel() {
  const t = useT();
  const now = useNow(60_000);
  const q = useQuery({ queryKey: ["moderation-issues"], queryFn: ({ signal }) => getJson<{ issues: QueuedIssueDto[] }>("/api/moderation/issues", { signal }), refetchInterval: 60_000 });
  const list = q.data?.issues;
  return (
    <Section title={t("Reports about Storm Central")} subtitle={t("Mistakes, ideas, warnings and security problems people wrote about on our website.")}>
      {q.isPending ? <Skeleton className="h-24" /> : q.error ? <ErrorNote error={q.error} what="the reports" /> : list?.length ? (
        <div className="divide-y divide-line">
          {list.map((i) => (
            <Issue key={i.id} issue={i} now={now} />
          ))}
        </div>
      ) : (
        <p className="note">{t("Nobody has written anything yet.")}</p>
      )}
    </Section>
  );
}
