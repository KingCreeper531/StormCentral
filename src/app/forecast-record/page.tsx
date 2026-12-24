import type { Metadata } from "next";
import { RecordPage } from "@/components/record/record-page";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { PageHead } from "@/components/ui/section";
import { T } from "@/components/ui/t";

export const metadata: Metadata = {
  title: "How close was the forecast?",
  description: "Every day we save our forecast for airports in all 48 connected states and compare it with what was measured there, beside the National Weather Service's own forecast.",
  alternates: { canonical: "/forecast-record" },
};

export default function ForecastRecordPage() {
  return (
    <SubpageShell width="max-w-5xl">
      <PageHead title={<T>How close was the forecast?</T>} back={{ href: "/", label: <T>Daily</T> }}>
        <T>{"What we said for the days ahead, compared with what was measured, beside the National Weather Service's forecast."}</T>
      </PageHead>
      <RecordPage />
    </SubpageShell>
  );
}
