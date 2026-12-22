import type { Metadata } from "next";
import { CommunityUnavailable } from "@/components/community/community-unavailable";
import { Scorecard } from "@/components/community/scorecard";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { PageHead } from "@/components/ui/section";
import { T } from "@/components/ui/t";
import { COMMUNITY_ENABLED } from "@/lib/platform";

export const metadata: Metadata = {
  title: "Forecast scorecard",
  description: "How often the forecast model showed the weather that spotters reported.",
  alternates: { canonical: "/community/scorecard" },
};

/**
 * Static page shell; the data comes from /api/community/scorecard on the
 * client, so the static export (Android) never touches the database.
 */
export default function ScorecardPage() {
  if (!COMMUNITY_ENABLED)
    return (
      <SubpageShell>
        <CommunityUnavailable />
      </SubpageShell>
    );
  return (
    <SubpageShell width="max-w-3xl">
      <PageHead title={<T>Forecast vs. reality</T>} back={{ href: "/community", label: <T>Spotter network</T> }}>
        <T>How often the forecast model showed the weather that spotters reported.</T>
      </PageHead>
      <Scorecard />
    </SubpageShell>
  );
}
