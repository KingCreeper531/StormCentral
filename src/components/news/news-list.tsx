"use client";

import { ExternalLink, Newspaper } from "lucide-react";
import Link from "@/components/ui/link";
import { useMemo, useState } from "react";
import { useNews } from "@/hooks/use-news";
import { useNow } from "@/hooks/use-now";
import type { NewsItem, NewsTopic } from "@/lib/feeds/news";
import { useT } from "@/lib/i18n/use-t";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { ErrorNote, Skeleton } from "@/components/ui/misc";
import { EmptyState } from "@/components/ui/empty-state";
import { Sections } from "../ui/section";
import { NewsThumb } from "./news-picture";

const TOPICS: { id: NewsTopic | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "severe", label: "Severe storms" },
  { id: "tropical", label: "Tropical" },
  { id: "winter", label: "Winter" },
  { id: "flood", label: "Flooding" },
  { id: "heat", label: "Heat and drought" },
  { id: "fire", label: "Wildfire" },
  { id: "climate", label: "Climate" },
  { id: "science", label: "Science" },
];
export const TOPIC_LABEL = Object.fromEntries(TOPICS.map((x) => [x.id, x.label])) as Record<NewsTopic, string>;

/** A story's page on Storm Central. */
export const newsHref = (item: { id: string }) => `/news/read?id=${encodeURIComponent(item.id)}`;

/** The newest weather stories, filterable by topic. Each opens on its own page here (news-reader.tsx). */
export function NewsList() {
  const t = useT();
  const news = useNews();
  const now = useNow(60_000);
  const [topic, setTopic] = useState<NewsTopic | "all">("all");
  const items = useMemo(() => news.data?.items ?? [], [news.data]);
  // A topic there's no news for can't be chosen. It stays in its place, or the list would move when the news comes in.
  const empty = (id: string) => id !== "all" && !!news.data && !items.some((i) => i.topics.includes(id as NewsTopic));
  const shown = topic === "all" ? items : items.filter((i) => i.topics.includes(topic));

  return (
    <Sections>
      <div className="page-section pt-4">
        <div role="group" aria-label={t("Topics")} className="mb-2 flex flex-wrap gap-1.5">
          {TOPICS.map((x) => {
            const active = topic === x.id;
            return (
              <button
                key={x.id}
                type="button"
                aria-pressed={active}
                disabled={empty(x.id)}
                onClick={() => setTopic(x.id)}
                className={cn(
                  "min-h-8 rounded-full border px-3 text-[0.8125rem] font-medium transition-colors pointer-coarse:min-h-11 pointer-coarse:min-w-11",
                  active ? "border-accent bg-surface-3 text-ink" : "border-line text-ink-2 not-disabled:hover:bg-surface-2 not-disabled:hover:text-ink disabled:opacity-45",
                )}
              >
                {t(x.label)}
              </button>
            );
          })}
        </div>

        {news.isPending ? (
          <ul className="divide-y divide-line" aria-busy>
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="py-4">
                <Skeleton className="mb-2 h-3 w-32" />
                <Skeleton className="mb-2 h-5 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </li>
            ))}
          </ul>
        ) : news.isError && !items.length ? (
          <ErrorNote error={news.error} what="the news" />
        ) : !shown.length ? (
          <EmptyState icon={<Newspaper className="size-6 text-ink-2" aria-hidden />} title={t("No stories right now")}>
            {t("Check back soon.")}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((item) => (
              <NewsCard key={item.id} item={item} now={now} />
            ))}
          </ul>
        )}

        {news.data && (
          <p className="note mt-2 border-t border-line pt-4">
            {t("Storm Central's own stories, written from official weather data, news and forecasts from the National Weather Service, NOAA and NASA, and headlines from Yale Climate Connections and outlets found by Google News.")}
            {news.data.unavailable.length > 0 && ` ${t("Not available right now: {sources}.", { sources: news.data.unavailable.join(", ") })}`}
          </p>
        )}
      </div>
    </Sections>
  );
}

function NewsCard({ item, now }: { item: NewsItem; now: number }) {
  const t = useT();
  const when = Date.parse(item.published);
  // Every story has its page here. An outlet's text belongs to it, so its page leads on to the outlet.
  const elsewhere = !item.body?.length;
  const picture = item.picture;
  const topics = item.topics.filter((x) => TOPIC_LABEL[x]).slice(0, 3);
  return (
    <li>
      <Link href={newsHref(item)} className="group flex items-start gap-4 max-[17rem]:flex-wrap rounded-[var(--radius-control)] py-4">
        {/* With very large text the picture goes under the words. */}
        <div className="min-w-0 flex-1 wrap-break-word max-[17rem]:basis-full">
          <p className="note flex flex-wrap items-center gap-x-2.5">
            <span className="min-w-0 font-semibold">{item.publisher}</span>
            <time dateTime={item.published} className="shrink-0 tabular">
              {timeAgo(when, now, t)}
            </time>
            {elsewhere && (
              <span className="ml-auto inline-flex shrink-0 items-center gap-1">
                <ExternalLink className="size-3.5" aria-hidden /> {t("On their site")}
              </span>
            )}
          </p>
          <h2 className="mt-1 text-base leading-[1.375rem] font-[650] tracking-[-0.01em] text-ink group-hover:underline sm:text-[1.0625rem]">{item.title}</h2>
          {item.summary && <p className="mt-1.5 line-clamp-2 text-[0.90625rem] leading-[1.3125rem] text-ink-2">{item.summary}</p>}
          {topics.length > 0 && (
            <p className="mt-2 flex flex-wrap gap-1">
              {topics.map((x) => (
                <span key={x} className="rounded-full bg-surface-3 px-2 py-0.5 text-[0.78125rem] font-medium text-ink">
                  {t(TOPIC_LABEL[x])}
                </span>
              ))}
            </p>
          )}
        </div>
        {picture?.small && <NewsThumb picture={{ ...picture, small: picture.small }} className="mt-1 aspect-[3/2] w-24 sm:w-36" />}
      </Link>
    </li>
  );
}
