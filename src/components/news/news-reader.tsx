"use client";

import { ExternalLink } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useNews } from "@/hooks/queries";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { EmptyState, ErrorNote, Skeleton } from "@/components/ui/misc";
import { BackLink, SECTION_TITLE } from "../ui/section";
import { TOPIC_LABEL } from "./news-list";

/**
 * A story read on Storm Central: a public-domain one (NOAA, NASA) with credit
 * and a link to the original, or one of our own with the data it came from.
 * Its full text comes from the news feed as plain text blocks (never HTML).
 */
export function NewsReader() {
  const t = useT();
  const id = useSearchParams().get("id");
  const news = useNews();
  const item = news.data?.items.find((i) => i.id === id);

  const back = <BackLink href="/news">{t("Weather news")}</BackLink>;

  if (news.isPending)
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
  if (news.isError && !news.data)
    return (
      <div className="page-section pt-0">
        {back}
        <ErrorNote error={news.error} what="the news" />
      </div>
    );
  if (!item?.body?.length)
    return (
      <div className="page-section pt-0">
        {back}
        <EmptyState title={t("This story isn't available anymore")}>{t("Stories stay in the news for a week.")}</EmptyState>
      </div>
    );

  const date = new Date(item.published).toLocaleDateString(t.locale, { month: "long", day: "numeric", year: "numeric" });
  return (
    <article className="page-section pt-0">
      {back}
      <header className="mb-6">
        <p className="note flex flex-wrap gap-x-2.5">
          <span className="font-semibold">{item.publisher}</span>
          <time dateTime={item.published}>{date}</time>
        </p>
        <h1 className="mt-1.5 text-[1.625rem] leading-8 font-[650] tracking-[-0.022em] text-balance text-ink sm:text-[2rem] sm:leading-[2.375rem]">{item.title}</h1>
        {item.topics.some((x) => TOPIC_LABEL[x]) && (
          <p className="mt-3 flex flex-wrap gap-1">
            {item.topics.filter((x) => TOPIC_LABEL[x]).slice(0, 3).map((x) => (
              <span key={x} className="rounded-full bg-surface-3 px-2 py-0.5 text-[0.78125rem] font-medium text-ink">
                {t(TOPIC_LABEL[x])}
              </span>
            ))}
          </p>
        )}
      </header>
      <div className="space-y-4 text-[15px] leading-relaxed text-ink sm:text-base">
        {item.body.map((b, i) =>
          b.type === "h" ? (
            <h2 key={i} className={cn(SECTION_TITLE, "pt-2")}>
              {b.text}
            </h2>
          ) : b.type === "li" ? (
            <p key={i} className="relative pl-5 before:absolute before:left-1 before:text-ink-3 before:content-['•']">
              {b.text}
            </p>
          ) : b.type === "quote" ? (
            <blockquote key={i} className="border-l-2 border-line-strong pl-4 text-ink-2">
              {b.text}
            </blockquote>
          ) : (
            <p key={i}>{b.text}</p>
          ),
        )}
      </div>
      <footer className="note mt-8 border-t border-line pt-4">
        {item.source === "stormcentral" ? (
          <>
            <p>{t("Storm Central wrote this story automatically from official weather data. Always follow the National Weather Service and local officials.")}</p>
            {!!item.sourceLinks?.length && (
              <p className="mt-2">
                {t("Sources:")}{" "}
                {item.sourceLinks.map((l, i) => (
                  <span key={l.url}>
                    {i > 0 && ", "}
                    <a href={l.url} target="_blank" rel="noopener noreferrer" className="font-medium text-accent hover:underline">
                      {l.name}
                    </a>
                  </span>
                ))}
              </p>
            )}
          </>
        ) : (
          <>
            <p>{t("This story was published by {publisher}, a U.S. government agency. Its text is in the public domain.", { publisher: item.publisher })}</p>
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1.5 font-medium text-accent hover:underline">
              {t("Read the original, with photos, at {publisher}", { publisher: item.publisher })} <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </>
        )}
      </footer>
    </article>
  );
}
