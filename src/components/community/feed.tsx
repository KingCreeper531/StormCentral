"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { useFeed } from "@/hooks/later-queries";
import { useFailure } from "@/hooks/use-failure";
import { useFormat } from "@/hooks/use-format";
import { useNow } from "@/hooks/use-now";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { Button } from "../ui/button";
import { ErrorNote, Skeleton } from "../ui/misc";
import { EmptyState } from "../ui/empty-state";
import { Tabs } from "../ui/tabs";
import { PostCard } from "./post-card";

type Tab = "latest" | "nearby" | "top";

/** English keys; `{radius}` is filled at render. */
const EMPTY: Record<Tab, { title: string; body: string }> = {
  latest: { title: "No reports yet", body: "Reports from spotters appear here as they are posted." },
  nearby: { title: "No reports nearby", body: "Nothing has been reported within {radius} of this location." },
  top: { title: "No reports in the last 24 hours", body: "Confirmed reports from the past day are ranked here." },
};

function PostSkeleton() {
  return (
    <div className="flex gap-3 py-4" aria-hidden>
      <Skeleton className="size-8 shrink-0 rounded-full" />
      <div className="min-w-0 flex-1 space-y-2.5 pt-1">
        <Skeleton className="h-3 w-2/5" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-3/4" />
      </div>
    </div>
  );
}

/**
 * Report feed: underline tabs on top and posts separated by
 * hairlines. With `user`, it lists that spotter's reports and has no tabs.
 */
export function Feed({ user }: { user?: string }) {
  const t = useT();
  const loc = useAppStore((s) => s.location);
  const hydrated = useAppStore((s) => s.hydrated);
  const setComposerOpen = useAppStore((s) => s.setComposerOpen);
  const [tab, setTab] = useState<Tab>("latest");
  const now = useNow(60_000);
  const fmt = useFormat();
  const nearbyKm = Math.round(useAppStore((s) => s.radiusKm));
  const radius = fmt.distanceKm(nearbyKm);
  const params: Record<string, string> = user
    ? { user }
    : tab === "nearby"
      ? { sort: "nearby", lat: loc.lat.toFixed(3), lon: loc.lon.toFixed(3), radiusKm: String(nearbyKm) }
      : tab === "top"
        ? { sort: "top", hours: "24" }
        : { sort: "latest" };
  const feed = useFeed(params);
  // Held while it's asked again, or the page would say "loading" and "couldn't load" in turns.
  const failed = useFailure(`feed ${JSON.stringify(params)}`, feed);
  const posts = feed.data?.pages.flatMap((p) => p.posts) ?? [];
  const empty = user ? { title: "No reports yet", body: "This spotter hasn't posted any reports." } : EMPTY[tab];

  return (
    <section className={user ? "-mt-3" : "page-section pt-1"} aria-label={user ? t("Reports") : t("Spotter reports")}>
      {!user && (
        <div className="border-b border-line">
          <Tabs<Tab>
            ariaLabel={t("Feed")}
            value={tab}
            onChange={setTab}
            className="gap-5"
            items={[
              { value: "latest", label: t("Latest") },
              { value: "nearby", label: t("Nearby") },
              { value: "top", label: t("Top 24 h") },
            ]}
          />
        </div>
      )}
      {!user && tab === "nearby" && hydrated && (
        <p className="note truncate border-b border-line py-2">
          {t("Within {radius} of {place}", { radius, place: loc.name })}
        </p>
      )}

      <div role={user ? undefined : "tabpanel"} aria-label={user ? undefined : t("Reports")}>
        {feed.isPending && !failed && (
          <div className="divide-y divide-line">
            <PostSkeleton />
            <PostSkeleton />
            <PostSkeleton />
          </div>
        )}
        {failed && (
          <div className="py-4">
            <ErrorNote error={failed} what="reports" />
          </div>
        )}
        {!feed.isPending && !posts.length && !failed && (
          <EmptyState title={t(empty.title)}>
            <p>{t(empty.body, { radius })}</p>
            {!user && (
              <Button size="sm" className="mt-3" onClick={() => setComposerOpen(true)}>
                {t("Report weather")}
              </Button>
            )}
          </EmptyState>
        )}
        {posts.length > 0 && (
          <div className="divide-y divide-line">
            {posts.map((p) => (
              <PostCard key={p.id} post={p} now={now} flush />
            ))}
          </div>
        )}
      </div>

      {feed.hasNextPage && (
        <div className="flex justify-center border-t border-line pt-4">
          <Button onClick={() => feed.fetchNextPage()} disabled={feed.isFetchingNextPage}>
            {feed.isFetchingNextPage && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {t("Load more")}
          </Button>
        </div>
      )}
    </section>
  );
}
