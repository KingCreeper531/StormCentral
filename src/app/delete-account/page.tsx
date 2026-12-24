import type { Metadata } from "next";
import { DeleteAccountHelp } from "@/components/settings/delete-account";
import { SubpageShell } from "@/components/shell/subpage-shell";

export const metadata: Metadata = {
  title: "Delete your Storm Central account",
  description: "How to delete your Storm Central account and what it posted, in the app, on this page or by email.",
  alternates: { canonical: "/delete-account" },
};

/** Also the account deletion address on Google Play, so it has to work without the app. */
export default function DeleteAccountPage() {
  return (
    <SubpageShell width="max-w-[760px]">
      <DeleteAccountHelp />
    </SubpageShell>
  );
}
