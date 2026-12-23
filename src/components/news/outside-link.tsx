"use client";

import { openOutsidePage, opensOutsidePages } from "@/lib/native/outside";
import { useT } from "@/lib/i18n/use-t";

/**
 * A link to another site's page. The installed apps that can open it inside the app do; everywhere else, and in
 * older apps, it is an ordinary link that opens a new tab or the person's browser.
 */
export function OutsideLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const t = useT();
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || !opensOutsidePages()) return;
        e.preventDefault();
        void openOutsidePage(href).then((opened) => {
          if (!opened) window.open(href, "_blank", "noopener,noreferrer");
        });
      }}
    >
      {children}
      <span className="sr-only"> {t("(opens in a new tab)")}</span>
    </a>
  );
}
