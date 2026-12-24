import type { Metadata } from "next";
import { NewsList } from "@/components/news/news-list";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { PageHead } from "@/components/ui/section";
import { T } from "@/components/ui/t";

export const metadata: Metadata = {
  title: "Weather news",
  description: "The newest weather stories: severe storms, hurricanes, winter storms, flooding, heat, wildfires and climate, with pictures, from the National Weather Service, NOAA, NASA and news outlets.",
  alternates: { canonical: "/news" },
};

export default function NewsPage() {
  return (
    <SubpageShell width="max-w-2xl">
      <PageHead title={<T>Weather news</T>}>
        <T>The newest weather stories, updated every few minutes.</T>
      </PageHead>
      <NewsList />
    </SubpageShell>
  );
}
