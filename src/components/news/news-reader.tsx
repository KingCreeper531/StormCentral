"use client";

import { ExternalLink } from "lucide-react";
import Link from "@/components/ui/link";
import { useSearchParams } from "next/navigation";
import { useNews } from "@/hooks/use-news";
import { useNewsStory } from "@/hooks/later-queries";
import { useNow } from "@/hooks/use-now";
import { withClock } from "@/lib/clock";
import type { NewsItem } from "@/lib/feeds/news";
import type { ArticleBlock } from "@/lib/feeds/news-parse";
import { useT } from "@/lib/i18n/use-t";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";
import { ErrorNote, Skeleton } from "@/components/ui/misc";
import { EmptyState } from "@/components/ui/empty-state";
import { BackLink } from "../ui/section";
import { SECTION_TITLE } from "../ui/section-title";
import { newsHref, TOPIC_LABEL } from "./news-list";
import { NewsFigure } from "./news-picture";
import { OutsideLink } from "./outside-link";

/** How many stories to offer under one that is read elsewhere. */
const MORE = 4;

/**
 * A story's page. Our own stories and the government's are here in full, with their pictures and a link to the
 * source under the headline and at the end. An outlet's text and pictures belong to it, so its story's page has the
 * headline, the outlet, the time, what its feed says about it, and a button that leads there. Everything from a feed
 * is shown as plain text, never as HTML.
 */
export function NewsReader() {
  const t = useT();
  const id = useSearchParams().get("id");
  const { item, isPending, error } = useNewsStory(id);

  const back = <BackLink href="/news">{t("Weather news")}</BackLink>;

  if (isPending)
    return (
      <div className="page-section pt-0" aria-busy>
        {back}
        <Skeleton className="mb-3 h-8 w-full" />
        <Skeleton className="mb-6 h-4 w-1/3" />
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="mb-3 h-16 w-full" />
        ))}
      </div>
    );
  if (error)
    return (
      <div className="page-section pt-0">
        {back}
        <ErrorNote error={error} what="the news" />
      </div>
    );
  if (!item)
    return (
      <div className="page-section pt-0">
        {back}
        <EmptyState title={t("This story isn't available anymore")}>{t("Our own stories stay for a week. Forecasts stay until they're over, and other outlets' stories while they're in the news.")}</EmptyState>
      </div>
    );

  return (
    <article className="page-section pt-0">
      {back}
      <StoryHead item={item} />
      {item.body?.length ? <FullStory item={item} body={item.body} /> : <ElsewhereStory item={item} />}
    </article>
  );
}

function StoryHead({ item }: { item: NewsItem }) {
  const t = useT();
  const when = new Date(item.published).toLocaleString(t.locale, withClock({ month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }));
  const topics = item.topics.filter((x) => TOPIC_LABEL[x]).slice(0, 3);
  const now = useNow(60_000);
  return (
    <header className="mb-5">
      <p className="note flex flex-wrap gap-x-2.5">
        <span className="font-semibold">{item.publisher}</span>
        <time dateTime={item.published}>{when}</time>
      </p>
      <h1 className="mt-1.5 text-[1.625rem] leading-8 font-[650] tracking-[-0.022em] text-balance wrap-break-word text-ink sm:text-[2rem] sm:leading-[2.375rem]">{item.title}</h1>
      {topics.length > 0 && (
        <p className="mt-3 flex flex-wrap gap-1">
          {topics.map((x) => (
            <span key={x} className="rounded-full bg-surface-3 px-2 py-0.5 text-[0.78125rem] font-medium text-ink">
              {t(TOPIC_LABEL[x])}
            </span>
          ))}
        </p>
      )}
      {item.ends && Date.parse(item.ends) <= now && <p className="mt-3 text-sm font-semibold text-ink">{t("This forecast is out of date.")}</p>}
      {!!item.body?.length && <Sources item={item} className="mt-3" />}
    </header>
  );
}

/** Where a story read here comes from: the official data behind one of ours, or the page it was published on. */
function Sources({ item, className }: { item: NewsItem; className?: string }) {
  const t = useT();
  const links = item.source === "stormcentral" ? (item.sourceLinks ?? []) : [{ name: item.publisher, url: item.url }];
  if (!links.length) return null;
  return (
    <p className={cn("note", className)}>
      {item.source === "stormcentral" ? t("Sources:") : t("Original:")}{" "}
      {links.map((l, i) => (
        <span key={l.url}>
          {i > 0 && ", "}
          <OutsideLink href={l.url} className="font-medium text-accent hover:underline">
            {l.name}
          </OutsideLink>
        </span>
      ))}
    </p>
  );
}

const TEXT = "space-y-4 text-[0.9375rem] leading-relaxed wrap-break-word text-ink sm:text-base";

function Block({ block, sourceUrl }: { block: ArticleBlock; sourceUrl: string }) {
  switch (block.type) {
    case "picture":
      return <NewsFigure picture={block.picture} sourceUrl={sourceUrl} />;
    case "h":
      return <h2 className={cn(SECTION_TITLE, "pt-2")}>{block.text}</h2>;
    case "li":
      return <p className="relative pl-5 before:absolute before:left-1 before:text-ink-3 before:content-['•']">{block.text}</p>;
    case "quote":
      return <blockquote className="border-l-2 border-line-strong pl-4 text-ink-2">{block.text}</blockquote>;
    default:
      return <p>{block.text}</p>;
  }
}

function FullStory({ item, body }: { item: NewsItem; body: ArticleBlock[] }) {
  const t = useT();
  return (
    <>
      {item.picture && <NewsFigure key={item.picture.src} picture={item.picture} sourceUrl={item.url} lead />}
      <div className={TEXT}>
        {body.map((b, i) => (
          <Block key={i} block={b} sourceUrl={item.url} />
        ))}
      </div>
      <footer className="note mt-8 border-t border-line pt-4">
        <p>
          {item.source === "stormcentral"
            ? t("Storm Central wrote this story automatically from official weather data. Always follow the National Weather Service and local officials.")
            : t("This was published by {publisher}, part of the U.S. government. It is in the public domain.", { publisher: item.publisher })}
        </p>
        <Sources item={item} className="mt-2" />
      </footer>
    </>
  );
}

/** A story that can only be read at the outlet: what we may say about it, ours on the same storm or fire, and the way there. */
function ElsewhereStory({ item }: { item: NewsItem }) {
  const t = useT();
  const items = useNews().data?.items ?? [];
  const { item: ours, isPending } = useNewsStory(item.ours);
  const topic = item.topics.find((x) => TOPIC_LABEL[x]);
  const more = topic ? items.filter((i) => i.body?.length && i.id !== item.ours && i.topics.includes(topic)).slice(0, MORE) : [];
  return (
    <>
      {item.picture && <NewsFigure picture={item.picture} sourceUrl={item.url} lead />}
      {item.summary && <p className={TEXT}>{item.summary}</p>}
      <p className="note mt-4">{t("{publisher} wrote this story, so its text and pictures are on their site.", { publisher: item.publisher })}</p>
      <OutsideLink href={item.url} className={buttonClass("primary", "md", "mt-3 h-auto min-h-11 max-w-full py-2 whitespace-normal")}>
        {t("Read the story at {publisher}", { publisher: item.publisher })} <ExternalLink className="size-4 shrink-0" aria-hidden />
      </OutsideLink>
      {ours && <StoryLinks title={t("Our story about this")} items={[ours]} />}
      {/* Once it's known whether ours goes above them, so that they don't move. */}
      {!isPending && topic && more.length > 0 && <StoryLinks title={t("Other stories you can read here: {topic}", { topic: t(TOPIC_LABEL[topic]) })} items={more} />}
    </>
  );
}

function StoryLinks({ title, items }: { title: string; items: NewsItem[] }) {
  const t = useT();
  return (
    <section className="mt-8 border-t border-line pt-5">
      <h2 className={SECTION_TITLE}>{title}</h2>
      <ul className="mt-1 divide-y divide-line">
        {items.map((i) => (
          <li key={i.id} className="wrap-break-word">
            <Link href={newsHref(i)} className="group block py-3">
              <span className="note flex flex-wrap gap-x-2.5">
                <span className="min-w-0 font-semibold">{i.publisher}</span>
                <time dateTime={i.published} className="shrink-0 tabular">
                  {timeAgo(Date.parse(i.published), undefined, t)}
                </time>
              </span>
              <span className="mt-0.5 block text-base leading-[1.375rem] font-[650] tracking-[-0.01em] text-ink group-hover:underline">{i.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
