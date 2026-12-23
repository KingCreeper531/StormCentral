"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { pictureText, pictureUrl, type NewsPicture } from "@/lib/feeds/news-pictures";
import { IS_STATIC_BUNDLE } from "@/lib/platform";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { OutsideLink } from "./outside-link";

const at = (src: string) => pictureUrl(src, IS_STATIC_BUNDLE);

/**
 * A story's picture with what it shows and whose it is. Its place has the picture's own shape from the start, so
 * nothing moves when it comes in, or doesn't. The whole picture shows, never cut: the agencies' names and the maps'
 * keys stand at the edges. Phones load the medium copy.
 */
export function NewsFigure({ picture, sourceUrl, lead = false }: { picture: NewsPicture; sourceUrl: string; lead?: boolean }) {
  const t = useT();
  const [failed, setFailed] = useState(false);
  const alt = pictureText(picture.alt, picture.vars, t);
  const caption = picture.caption && pictureText(picture.caption, picture.vars, t);
  return (
    <figure className={lead ? "my-5" : "my-6"}>
      <div className="grid w-full place-items-center overflow-hidden rounded-[var(--radius-control)] bg-surface-2" style={{ aspectRatio: `${picture.width} / ${picture.height}` }}>
        {failed ? (
          <div className="p-4 text-center">
            <p className="note">{t("This picture didn't load.")}</p>
            <OutsideLink href={picture.creditUrl ?? sourceUrl} className="mt-1 inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold text-accent hover:underline pointer-coarse:min-h-11">
              {t("See it at the source")} <ExternalLink className="size-3.5" aria-hidden />
            </OutsideLink>
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- already sized and compressed by the writing job, or on a government server
          <img
            src={at(picture.src)}
            srcSet={picture.medium ? `${at(picture.medium)} 800w, ${at(picture.src)} ${picture.width}w` : undefined}
            // 60vw rather than 100: on a phone's sharp screen the medium copy is plenty.
            sizes={picture.medium ? "(min-width: 640px) 640px, 60vw" : undefined}
            width={picture.width}
            height={picture.height}
            alt={alt}
            loading={lead ? "eager" : "lazy"}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="block h-auto w-full"
          />
        )}
      </div>
      <figcaption className="note mt-2">
        {caption && <span className="text-ink-2">{caption} </span>}
        <span>
          {t("Picture:")}{" "}
          {picture.creditUrl ? (
            <OutsideLink href={picture.creditUrl} className="font-medium text-accent hover:underline">
              {picture.credit}
            </OutsideLink>
          ) : (
            picture.credit
          )}
        </span>
      </figcaption>
    </figure>
  );
}

/** The small picture beside a story in the list. The headline says it all, so screen readers skip it; when it fails, its place just stays empty. */
export function NewsThumb({ picture, className }: { picture: NewsPicture & { small: string }; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={cn("grid shrink-0 place-items-center overflow-hidden rounded-[var(--radius-control)]", failed ? "invisible" : "bg-surface-2", className)} aria-hidden>
      {!failed && (
        // eslint-disable-next-line @next/next/no-img-element -- a small copy made for this list
        <img
          src={at(picture.small)}
          width={picture.width}
          height={picture.height}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="block size-full object-contain"
        />
      )}
    </span>
  );
}
