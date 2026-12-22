import type { Metadata } from "next";
import { AppSettings } from "@/components/settings/app-settings";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { PageHead } from "@/components/ui/section";
import { T } from "@/components/ui/t";

export const metadata: Metadata = {
  title: "Settings",
  description: "Theme, units, notifications and app options.",
  alternates: { canonical: "/settings" },
};

export default function SettingsPage() {
  return (
    <SubpageShell width="max-w-2xl">
      <PageHead title={<T>Settings</T>} />
      <AppSettings />
    </SubpageShell>
  );
}
