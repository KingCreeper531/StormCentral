import type { Metadata } from "next";
import { connection } from "next/server";
import { PrivacyPolicy } from "@/components/shell/privacy-policy";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { googleConfig } from "@/lib/auth/google";
import { passkeysHere } from "@/lib/auth/passkeys";
import { COMMUNITY_ENABLED } from "@/lib/platform";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Storm Central handles, why, and the control you have over it.",
  alternates: { canonical: "/privacy" },
};

/** Plain-language privacy policy (also the Microsoft Store's privacy policy URL). */
export default async function PrivacyPage() {
  // Up to this server's keys, not to the machine that built the app.
  if (COMMUNITY_ENABLED) await connection();
  return (
    <SubpageShell width="max-w-[760px]">
      <PrivacyPolicy google={COMMUNITY_ENABLED && googleConfig() !== null} passkeys={COMMUNITY_ENABLED && (await passkeysHere()) !== null} />
    </SubpageShell>
  );
}
