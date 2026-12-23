import type { Metadata } from "next";
import { Suspense } from "react";
import { NewsReader } from "@/components/news/news-reader";
import { SubpageShell } from "@/components/shell/subpage-shell";

export const metadata: Metadata = {
  title: "Weather news",
  description: "A weather story with its pictures and its source, on Storm Central.",
  // One page for every story (its id is in the query string): not worth indexing on its own.
  robots: { index: false, follow: true },
};

export default function NewsReadPage() {
  return (
    <SubpageShell width="max-w-2xl">
      <Suspense>
        <NewsReader />
      </Suspense>
    </SubpageShell>
  );
}
