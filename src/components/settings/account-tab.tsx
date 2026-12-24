"use client";

import { COMMUNITY_ENABLED } from "@/lib/platform";
import { AccountSection } from "./account-panel";
import { ChaserPanel } from "./chaser-panel";

/** Signed in. */
export function AccountTab() {
  return (
    <>
      <AccountSection />
      {COMMUNITY_ENABLED && <ChaserPanel />}
    </>
  );
}
