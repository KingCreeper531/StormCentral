import type { Metadata } from "next";
import { AlertsSettings } from "@/components/alerts/alerts-settings";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { PageHead } from "@/components/ui/section";
import { T } from "@/components/ui/t";

export const metadata: Metadata = {
  title: "Alerts and places",
  description: "Warning notifications for saved places, and custom forecast alerts.",
  alternates: { canonical: "/alerts" },
};

export default function AlertsPage() {
  return (
    <SubpageShell width="max-w-2xl">
      <PageHead title={<T>Alerts and places</T>}>
        <T>Warning notifications for the places you care about, and alerts for the conditions you’re waiting for.</T>
      </PageHead>
      <AlertsSettings />
    </SubpageShell>
  );
}
