"use client";

import { CloudOff } from "lucide-react";
import Link from "@/components/ui/link";
import { useT } from "@/lib/i18n/use-t";
import { SubpageShell } from "../shell/subpage-shell";
import { Button, buttonClass } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Section, Sections } from "../ui/section";

/** A page that needs our database, while that can't be had. `text`: which one, as a whole sentence (an English key). */
export function DatabaseDown({ text }: { text: string }) {
  const t = useT();
  return (
    <SubpageShell>
      {/* It answers with 200, so a search engine would keep this as the page. */}
      <meta name="robots" content="noindex" />
      <Sections rule={false}>
        <Section>
          <EmptyState icon={<CloudOff className="size-5 text-ink-2" aria-hidden />} title={t(text)}>
            <p>{t("The spotter network isn't answering. Weather and radar work as usual.")}</p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => window.location.reload()}>
                {t("Try again")}
              </Button>
              <Link href="/" className={buttonClass("secondary", "sm")}>
                {t("Back to weather")}
              </Link>
            </div>
          </EmptyState>
        </Section>
      </Sections>
    </SubpageShell>
  );
}
