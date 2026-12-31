import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DatabaseDown } from "@/components/community/database-down";
import { IssuesPanel } from "@/components/community/issues-panel";
import { ModerationQueue, SuspendedAccounts } from "@/components/community/moderation-queue";
import { RolesPanel } from "@/components/community/roles-panel";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { PageHead, Sections } from "@/components/ui/section";
import { T } from "@/components/ui/t";
import { getSessionUser } from "@/lib/auth/session";
import { fromDatabase } from "@/lib/server/from-database";

export const metadata: Metadata = { title: "Moderation", robots: { index: false } };

/** The moderators' review queue. Anyone else gets a 404, so the page doesn't advertise itself. */
export default async function ModerationPage() {
  const known = await fromDatabase(async () => ({ user: await getSessionUser() }));
  // Only for somebody with a sign-in: without one the database isn't asked, and the page stays "not found".
  if (known === null) return <DatabaseDown text="The moderation page can't be loaded right now." />;
  if (!known.user?.moderator) notFound();
  return (
    <SubpageShell width="max-w-3xl">
      <PageHead title={<T>Moderation</T>}>
        <T>What people reported, the auto mod held or the info checker doubts. Held weather reports come first, then the oldest. Keep or Let through leaves it up for everyone; Remove deletes it for everyone.</T>
      </PageHead>
      <Sections>
        <ModerationQueue />
        <IssuesPanel />
        <SuspendedAccounts />
        <RolesPanel />
      </Sections>
    </SubpageShell>
  );
}
