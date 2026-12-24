import { ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { CommunityUnavailable } from "@/components/community/community-unavailable";
import { Feed } from "@/components/community/feed";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { PageHead, Sections } from "@/components/ui/section";
import { T } from "@/components/ui/t";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { AboutAside, AboutDetails } from "./about";

export const metadata: Metadata = {
  title: "Spotter network",
  description: "Weather reports from people on the ground, confirmed by other spotters nearby.",
  alternates: { canonical: "/community" },
};

export default function CommunityPage() {
  if (!COMMUNITY_ENABLED)
    return (
      <SubpageShell>
        <CommunityUnavailable />
      </SubpageShell>
    );
  return (
    <SubpageShell width="max-w-5xl">
      <PageHead
        title={<T>Spotter network</T>}
        action={
          <Link href="/community/scorecard" className="inline-flex min-h-8 items-center gap-0.5 text-sm font-semibold text-accent hover:underline pointer-coarse:min-h-11">
            <T>Forecast scorecard</T>
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        }
      >
        <T>Reports from people on the ground: hail size, flooding, funnel clouds and sky photos. Reports also appear on the radar map.</T>
      </PageHead>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-x-12 vivid:lg:gap-x-4">
        <Sections className="content-start">
          <AboutDetails />
          <Feed />
        </Sections>
        <AboutAside />
      </div>
    </SubpageShell>
  );
}
