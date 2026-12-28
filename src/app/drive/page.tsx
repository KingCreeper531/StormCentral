import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DrivePage } from "@/components/drive/drive-page";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { PageHead } from "@/components/ui/section";
import { T } from "@/components/ui/t";
import { DRIVES } from "@/lib/drive/setting";

// Not for search engines while no page of ours leads here.
export const metadata: Metadata = { title: "Weather along a drive", robots: { index: false } };

export default function Drive() {
  if (!DRIVES) notFound();
  return (
    <SubpageShell>
      <PageHead title={<T>Weather along a drive</T>} back={{ href: "/", label: <T>Daily</T> }}>
        <T>{"What's likely on the way, at the time you'd be there."}</T>
      </PageHead>
      <DrivePage />
    </SubpageShell>
  );
}
