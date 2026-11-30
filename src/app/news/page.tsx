import type { Metadata } from "next";
import { NewsList } from "@/components/news/news-list";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { T } from "@/components/ui/t";

export const metadata: Metadata = {
  title: "Weather news",
  description: "The newest weather stories: severe storms, hurricanes, winter storms, flooding, heat, wildfires and climate, from NOAA, NASA and news outlets.",
  alternates: { canonical: "/news" },
};

export default function NewsPage() {
  return (
    <SubpageShell width="max-w-2xl">
      <header className="mb-5 sm:mb-6">
        <h1 className="text-xl font-semibold text-ink sm:text-2xl">
          <T>Weather news</T>
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-ink-2">
          <T>The newest weather stories, updated every few minutes.</T>
        </p>
      </header>
      <NewsList />
    </SubpageShell>
  );
}
