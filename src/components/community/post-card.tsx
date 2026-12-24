"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, EyeOff, Loader2, MessageSquare, ShieldCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { getJson } from "@/lib/api/http";
import { soundsLikeDanger } from "@/lib/automod/danger";
import { badgeFor, CATEGORIES, DEVELOPER_BADGE, SEVERITY_LABELS, type CommentDto, type PostDto, type PostedDto, isGenericPlace } from "@/lib/community";
import { placeName, reportRegion, reportTitle } from "@/lib/feeds/storm-parse";
import { NWS_BONUS, type NwsReportRef } from "@/lib/nws-match";
import { useT } from "@/lib/i18n/use-t";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { describeCode } from "@/lib/weather/wmo";
import { clockIn } from "@/lib/weather/view";
import { useForecast, useSession } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import { useNow } from "@/hooks/use-now";
import { Button } from "../ui/button";
import { useMagnitude } from "../radar/storm-detail";
import { Avatar } from "../ui/misc";
import { DangerNote, heldText } from "./automod-notes";
import { useCheckLabel } from "./check-label";
import { ActionMenu, confirmBlock, errorText, ReportDialog, useBlock, type MenuAction } from "./moderation";

/** Chip recipe from DESIGN.md §5: hairline, 4 px corners, 11 px text. Colour only as a swatch. */
const CHIP = "inline-flex items-center gap-1.5 rounded-[4px] border border-line px-1.5 py-px text-[11px] font-medium text-ink-2";

/** Swatch per severity level; the two lowest levels stay neutral. */
const SEVERITY_SWATCH: (string | null)[] = [null, null, "var(--color-caution)", "var(--color-nogo)"];

/** Comment input — the DESIGN.md input recipe (16 px text on touch so iOS doesn't zoom). */
const INPUT =
  "h-9 w-full min-w-0 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 text-sm text-ink outline-none focus:border-accent pointer-coarse:h-11 pointer-coarse:text-base";

async function send(url: string, method: "POST" | "DELETE", body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data;
}

/**
 * One spotter report. Unframed on purpose: lists separate posts with
 * hairlines (`divide-y`), and the radar overlay/sheet embed it directly.
 * `compact` drops the photo, comments and actions (used in summaries).
 */
export function PostCard({ post, now: nowProp, compact = false, flush = false }: { post: PostDto; now?: number; compact?: boolean; /** No side padding: the list has the page's own margin. */ flush?: boolean }) {
  const t = useT();
  const tick = useNow(60_000);
  const now = nowProp ?? tick;
  const fmt = useFormat();
  const qc = useQueryClient();
  const { data: viewer } = useSession();
  const [showComments, setShowComments] = useState(false);
  const [reporting, setReporting] = useState(false);
  const blockUser = useBlock();
  // Your confirmation shows at once; after that the list's own counts, as they refresh, are what counts.
  const served = `${post.viewerVerified}:${post.verifications}`;
  const [mine, setMine] = useState<{ over: string; on: boolean; n: number } | null>(null);
  const verified = mine?.over === served ? mine : { on: post.viewerVerified, n: post.verifications };
  const cat = CATEGORIES[post.category] ?? CATEGORIES.observation;
  const tier = badgeFor(post.author);
  const swatch = SEVERITY_SWATCH[post.severity] ?? null;
  const showHandle = post.author.displayName.toLowerCase() !== post.author.username.toLowerCase();

  const verify = useMutation({
    mutationFn: () => send(`/api/posts/${post.id}/verify`, "POST") as Promise<{ verified: boolean; count: number }>,
    onMutate: () => setMine({ over: served, on: !verified.on, n: verified.n + (verified.on ? -1 : 1) }),
    onSuccess: (r) => setMine({ over: served, on: r.verified, n: r.count }),
    onError: () => setMine(null),
  });
  const remove = useMutation({
    mutationFn: () => send(`/api/posts/${post.id}`, "DELETE"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["posts"] }),
  });

  const menu: MenuAction[] = [];
  if (viewer && !post.isOwn) {
    menu.push({ label: t("Report this report"), icon: "report", onSelect: () => setReporting(true) });
    menu.push({
      label: t("Block {name}", { name: post.author.displayName }),
      icon: "block",
      danger: true,
      onSelect: () => confirmBlock(post.author.displayName, t) && blockUser.mutate({ username: post.author.username, blocked: true }),
    });
    if (viewer.moderator)
      menu.push({
        label: t("Remove (moderator)"),
        icon: "remove",
        danger: true,
        onSelect: () => confirm(t("Remove this report for everyone?")) && remove.mutate(),
      });
  }

  const check = useCheckLabel(post.hidden ? undefined : post.check, CHIP);
  const snap = post.conditions;
  const profile = `/u/${post.author.username}`;

  return (
    <article className={cn("min-w-0", compact ? "py-3 first:pt-0 last:pb-0" : flush ? "py-4" : "p-4 sm:px-5")} aria-label={t("{category} report by {name}", { category: t(cat.label), name: post.author.displayName })}>
      <header className="flex items-start gap-3">
        {/* The name link next to it carries the accessible name; this one is a pointer shortcut. */}
        <Link href={profile} tabIndex={-1} aria-hidden className="shrink-0 pointer-coarse:-m-1.5 pointer-coarse:p-1.5">
          <Avatar name={post.author.displayName} hue={post.author.avatarHue} src={post.author.avatarUrl} size={32} />
        </Link>
        <div className="min-w-0 flex-1">
          {/* Always one line (name, then meta = two lines), so every header in a list has the same shape. */}
          <p className="flex min-w-0 items-baseline gap-2 text-sm leading-5 whitespace-nowrap">
            <Link href={profile} className="min-w-0 truncate font-semibold text-ink hover:underline pointer-coarse:-my-3 pointer-coarse:py-3">
              {post.author.displayName}
            </Link>
            {/* The display name defaults to the username; only show the handle when it adds something. */}
            {showHandle && <span className="hidden min-w-0 truncate note sm:inline">@{post.author.username}</span>}
            <span className="inline-flex shrink-0 items-center gap-1.5 note">
              <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: tier.color }} />
              {t(tier.name)}
            </span>
          </p>
          {/* One line: the place truncates first so time and distance stay readable. */}
          <p className="mt-0.5 flex min-w-0 items-center gap-2.5 note whitespace-nowrap">
            <time dateTime={new Date(post.createdAt).toISOString()} className="shrink-0 tabular">
              {timeAgo(post.createdAt, now, t)}
            </time>
            {!isGenericPlace(post.place) && <span className="min-w-0 truncate">{post.place}</span>}
            {post.distanceKm != null && <span className="shrink-0 tabular">{t("{distance} away", { distance: fmt.distanceKm(post.distanceKm) })}</span>}
          </p>
        </div>
      </header>

      {post.hidden && (
        <p className="mt-3 flex items-start gap-2 rounded-[var(--radius-control)] border border-caution/40 bg-caution/10 px-3 py-2 note">
          <EyeOff className="mt-px size-3.5 shrink-0" aria-hidden />
          <span>
            {heldText(post, t) ?? t("Hidden from others while moderators review reports about it. Only you can see it.")}
          </span>
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className={CHIP}>
          <span aria-hidden className="size-1.5 shrink-0 rounded-[1px]" style={{ background: cat.color }} />
          {t(cat.label)}
        </span>
        <span className={cn(CHIP, post.severity >= 3 && "text-ink")}>
          {swatch && <span aria-hidden className="size-1.5 shrink-0 rounded-[1px]" style={{ background: swatch }} />}
          {t(SEVERITY_LABELS[post.severity] ?? "")}
        </span>
        {post.nws && (
          <span className={cn(CHIP, "border-go/40 text-ink")}>
            <ShieldCheck className="size-3 shrink-0 text-go" aria-hidden />
            {t("Confirmed by NWS")}
          </span>
        )}
        {check.label}
      </div>
      {check.reasons}

      <p className={cn("mt-2 text-sm leading-relaxed break-words whitespace-pre-wrap text-ink", compact && "line-clamp-3")}>{post.body}</p>

      {post.nws && !compact && <NwsMatch report={post.nws} />}

      {post.image && !compact && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={post.image.url}
          alt={t("Photo: {category}", { category: t(cat.label) })}
          loading="lazy"
          decoding="async"
          className="mt-3 w-full rounded-[var(--radius-control)] border border-line bg-surface-2 object-cover"
          style={{ aspectRatio: post.image.width && post.image.height ? `${post.image.width} / ${post.image.height}` : "4 / 3", maxHeight: 440 }}
        />
      )}

      {snap && (
        <p className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
          <span className="text-ink-2">{t("Model at report time")}</span>
          <span className="text-ink-2 tabular">
            {fmt.temp(snap.tempC)}, {t(describeCode(snap.code).label)}
            {snap.windMs != null && `, ${t("wind {speed}", { speed: fmt.wind(snap.windMs) })}`}
            {snap.gustMs != null && ` (${t("gust {speed}", { speed: fmt.wind(snap.gustMs) })})`}
          </span>
        </p>
      )}

      {!compact && (
        <footer className="mt-3 -ml-2.5 flex flex-wrap items-center gap-1">
          {viewer && !post.isOwn ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => verify.mutate()}
              aria-pressed={verified.on}
              aria-label={
                verified.on
                  ? t("Verified, {n} (confirmed by you)", { n: verified.n })
                  : t.plural(verified.n, "I can confirm, {n} confirmation", "I can confirm, {n} confirmations")
              }
              className={cn(verified.on && "bg-surface-3 text-ink hover:bg-surface-3")}
            >
              <BadgeCheck className={cn("size-4", verified.on && "text-go")} aria-hidden />
              {verified.on ? t("Confirmed") : t("Confirm")}
              <span className={cn("tabular", verified.on ? "text-ink-2" : "text-ink-2")}>{verified.n}</span>
            </Button>
          ) : (
            <span className="inline-flex h-8 items-center gap-1.5 px-2.5 note pointer-coarse:min-h-11">
              <BadgeCheck className="size-4" aria-hidden />
              <span className="tabular">{t.plural(verified.n, "{n} confirmation", "{n} confirmations")}</span>
            </span>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowComments((s) => !s)}
            aria-expanded={showComments}
            aria-label={t.plural(post.comments, "{n} comment", "{n} comments")}
            className={cn(showComments && "bg-surface-2 text-ink")}
          >
            <MessageSquare className="size-4" aria-hidden />
            <span className="tabular">{post.comments}</span>
          </Button>
          {post.isOwn && (
            <Button
              variant="danger"
              size="sm"
              onClick={() => confirm(t("Delete this report?")) && remove.mutate()}
              disabled={remove.isPending}
              className="ml-auto"
            >
              {remove.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
              {t("Delete")}
            </Button>
          )}
          {menu.length > 0 && (
            <div className="ml-auto">
              <ActionMenu label={t("More actions")} actions={menu} />
            </div>
          )}
        </footer>
      )}
      {(blockUser.error || remove.error) && (
        <p role="alert" className="mt-2 note">
          {errorText(t, ((blockUser.error ?? remove.error) as Error).message)}
        </p>
      )}
      {showComments && <Comments postId={post.id} lon={post.lon} now={now} />}
      {reporting && <ReportDialog type="post" id={post.id} onClose={() => setReporting(false)} />}
    </article>
  );
}

function Comments({ postId, lon, now }: { postId: string; lon: number; now: number }) {
  const t = useT();
  const qc = useQueryClient();
  const { data: viewer } = useSession();
  const [body, setBody] = useState("");
  const list = useQuery({
    queryKey: ["comments", postId],
    queryFn: ({ signal }) => getJson<{ comments: CommentDto[] }>(`/api/posts/${postId}/comments`, { signal }).then((r) => r.comments),
  });
  const add = useMutation({
    mutationFn: () => send(`/api/posts/${postId}/comments`, "POST", { body }) as Promise<PostedDto>,
    onSuccess: () => {
      setBody("");
      void qc.invalidateQueries({ queryKey: ["comments", postId] });
      void qc.invalidateQueries({ queryKey: ["posts"] });
    },
  });
  const comments = list.data ?? [];
  const [reporting, setReporting] = useState<string | null>(null);
  const blockUser = useBlock();
  const removeComment = useMutation({
    mutationFn: (id: string) => send(`/api/comments/${id}`, "DELETE"),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["comments", postId] });
      void qc.invalidateQueries({ queryKey: ["posts"] });
    },
  });
  const commentMenu = (c: CommentDto): MenuAction[] => {
    if (!viewer) return [];
    if (c.isOwn)
      return [{ label: t("Delete comment"), icon: "delete", danger: true, onSelect: () => confirm(t("Delete this comment?")) && removeComment.mutate(c.id) }];
    const items: MenuAction[] = [
      { label: t("Report comment"), icon: "report", onSelect: () => setReporting(c.id) },
      {
        label: t("Block {name}", { name: c.author.displayName }),
        icon: "block",
        danger: true,
        onSelect: () => confirmBlock(c.author.displayName, t) && blockUser.mutate({ username: c.author.username, blocked: true }),
      },
    ];
    if (viewer.moderator)
      items.push({
        label: t("Remove (moderator)"),
        icon: "remove",
        danger: true,
        onSelect: () => confirm(t("Remove this comment for everyone?")) && removeComment.mutate(c.id),
      });
    return items;
  };
  // "{signIn} to comment." with the link in place of {signIn} (fill leaves an unknown placeholder as it is).
  const [rulesBefore, rulesAfter = ""] = t("By posting, you agree to follow the {guidelines}.").split("{guidelines}");
  const [signInBefore, signInAfter = ""] = t("{signIn} to comment.").split("{signIn}");
  return (
    <div className="mt-2 border-t border-line pt-1">
      {list.isLoading && <p className="py-2.5 note">{t("Loading comments…")}</p>}
      {list.error && <p className="py-2.5 note">{t("Couldn't load comments.")}</p>}
      {comments.length > 0 && (
        <ul className="divide-y divide-line" aria-label={t("Comments")}>
          {comments.map((c) => (
            <li key={c.id} className="flex gap-2.5 py-2.5">
              <Avatar name={c.author.displayName} hue={c.author.avatarHue} src={c.author.avatarUrl} size={24} />
              <div className="min-w-0 flex-1">
                <p className="flex min-w-0 items-baseline gap-2 text-sm leading-5">
                  <span className="truncate font-semibold text-ink">{c.author.displayName}</span>
                  {c.author.developer && (
                    <span className="inline-flex shrink-0 items-center gap-1 note">
                      <span aria-hidden className="size-1.5 rounded-full" style={{ background: DEVELOPER_BADGE.color }} />
                      {t(DEVELOPER_BADGE.name)}
                    </span>
                  )}
                  <span className="shrink-0 note tabular">{timeAgo(c.createdAt, now, t)}</span>
                </p>
                <p className="text-sm leading-relaxed break-words whitespace-pre-wrap text-ink-2">{c.body}</p>
                {c.hidden && (
                  <p className="mt-0.5 note">
                    {heldText(c, t) ?? t("Hidden from others while moderators review it.")}
                  </p>
                )}
              </div>
              <div className="-mt-1 -mr-2 shrink-0">
                <ActionMenu label={t("Comment actions")} actions={commentMenu(c)} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {viewer && (soundsLikeDanger(body) || (!body && add.data?.danger)) && <DangerNote lon={lon} className="mt-2" />}
      {viewer ? (
        <form
          className="flex gap-2 pt-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim()) add.mutate();
          }}
        >
          <input
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={500}
            placeholder={t("Add a comment")}
            aria-label={t("Add a comment")}
            enterKeyHint="send"
            className={INPUT}
          />
          <Button type="submit" variant="primary" disabled={add.isPending || !body.trim()}>
            {t("Post")}
          </Button>
        </form>
      ) : (
        <p className="pt-2 note">
          {signInBefore}
          <Link href="/login" className="font-medium text-accent hover:underline">
            {t("Sign in")}
          </Link>
          {signInAfter}
        </p>
      )}
      {viewer && body && !add.error && <p className="mt-1.5 label">{t("No ads, insults, or other people's phone numbers or addresses.")}</p>}
      {viewer && (
        <p className="mt-1.5 label">
          {rulesBefore}
          <Link href="/community/guidelines" className="text-ink-2 underline underline-offset-2">
            {t("community guidelines")}
          </Link>
          {rulesAfter}
        </p>
      )}
      {(add.error || blockUser.error || removeComment.error) && (
        <p role="alert" className="mt-2 note">
          {errorText(t, ((add.error ?? blockUser.error ?? removeComment.error) as Error).message)}
        </p>
      )}
      {reporting && <ReportDialog type="comment" id={reporting} onClose={() => setReporting(null)} />}
    </div>
  );
}

/** The NWS storm report that confirmed a report: what, where and when, as the NWS logged it. */
function NwsMatch({ report: r }: { report: NwsReportRef }) {
  const t = useT();
  const magnitude = useMagnitude();
  const timeZone = useForecast().data?.timezone;
  const size = magnitude(r);
  const where = [placeName(r.place), t(reportRegion(r.state) ?? "")].filter(Boolean).join(", ");
  const when = clockIn(timeZone, r.time, t.locale);
  return (
    <p className="mt-3 note">
      <span className="text-ink-2">
        {t("NWS storm report")}: {t(reportTitle(r.typeText))}
        {size && ` ${size}`}, {where}, <span className="tabular">{when}</span>
      </span>{" "}
      {t("Counts as {n} confirmations.", { n: NWS_BONUS })}
    </p>
  );
}
