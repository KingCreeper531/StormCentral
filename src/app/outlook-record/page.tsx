import type { Metadata } from "next";
import { OutlookRecordPage } from "@/components/record/outlook-record-page";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { PageHead } from "@/components/ui/section";
import { T } from "@/components/ui/t";

export const metadata: Metadata = {
  title: "How good is the automatic storm outlook?",
  description: "Every automatic storm outlook we published, compared with the severe weather that was reported afterwards. An unofficial experiment, not a warning.",
  alternates: { canonical: "/outlook-record" },
};

export default function Page() {
  return (
    <SubpageShell width="max-w-5xl">
      <PageHead title={<T>How good is the automatic storm outlook?</T>} back={{ href: "/?mode=severe", label: <T>Radar</T> }}>
        <T>Every outlook our computer published, compared with the severe weather that was reported afterwards. The outlook is an unofficial experiment, not a warning.</T>
      </PageHead>
      <OutlookRecordPage />
    </SubpageShell>
  );
}
