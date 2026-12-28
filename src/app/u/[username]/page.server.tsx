import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Feed } from "@/components/community/feed";
import { DatabaseDown } from "@/components/community/database-down";
import { ProfileActions } from "@/components/community/profile-actions";
import { SubpageShell } from "@/components/shell/subpage-shell";
import { Avatar } from "@/components/ui/misc";
import { Figure, PAGE_TITLE, Section, Sections } from "@/components/ui/section";
import { T } from "@/components/ui/t";
import { getSessionUser } from "@/lib/auth/session";
import { TIERS } from "@/lib/community-more";
import { badgeFor, rankOf, tierFor } from "@/lib/spotter-rank";
import { getProfile } from "@/lib/server/community-repo";
import { fromDatabase } from "@/lib/server/from-database";
import { cn } from "@/lib/utils";
import { blockedBetween, isBlocking } from "@/lib/server/moderation-repo";
import { HiddenFeedNote, JoinedLine, RankProgress, SuspensionNote } from "./profile-text";

type Params = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { username } = await params;
  return { title: `@${username}`, alternates: { canonical: `/u/${encodeURIComponent(username)}` } };
}

export default async function ProfilePage({ params }: Params) {
  const { username } = await params;
  if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) notFound();
  const known = await fromDatabase(async () => {
    const [profile, viewer] = await Promise.all([getProfile(username), getSessionUser()]);
    const other = !!profile && !!viewer && viewer.id !== profile.id;
    const iBlocked = other && (await isBlocking(viewer.id, profile.id));
    return { profile, viewer, iBlocked, separated: other && (iBlocked || (await blockedBetween(viewer.id, profile.id))) };
  });
  if (!known) return <DatabaseDown text="This profile can't be loaded right now." />;
  const { profile, viewer, iBlocked, separated } = known;
  if (!profile) notFound();
  const isSelf = viewer?.id === profile.id;
  const suspendedNow = profile.suspendedUntil != null;
  // Suspended accounts' reports are hidden from everyone but themselves and moderators.
  const showFeed = !separated && (!suspendedNow || isSelf || !!viewer?.moderator);
  // A granted Trusted Spotter ranks at least that; progress to the next rank still counts confirmations.
  const tier = tierFor(rankOf(profile));
  const badge = badgeFor(profile);
  const nextTier = [...TIERS].reverse().find((t) => t.min > rankOf(profile));

  return (
    <SubpageShell>
      <Sections rule={false}>
        <Section aria-labelledby="profile-name">
          <div className="flex items-center gap-4">
            <Avatar name={profile.displayName} hue={profile.avatarHue} src={profile.avatarUrl} size={56} />
            <div className="min-w-0 flex-1">
              <h1 id="profile-name" className={cn(PAGE_TITLE, "truncate")}>
                {profile.displayName}
              </h1>
              <p className="truncate note">
                <JoinedLine username={profile.username} createdAt={profile.createdAt} />
              </p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-ink-2">
                <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: badge.color }} />
                <T>{badge.name}</T>
              </p>
            </div>
            <div className="self-start">
              <ProfileActions username={profile.username} displayName={profile.displayName} userId={profile.id} blocked={iBlocked} />
            </div>
          </div>
          {suspendedNow && (
            <p className="mt-3 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 py-2 text-sm text-ink-2">
              <SuspensionNote until={profile.suspendedUntil!} />
            </p>
          )}

          <div className="mt-4 grid grid-cols-1 gap-4 border-t border-line pt-4 sm:grid-cols-2 sm:gap-8">
            <div className="grid grid-cols-[auto_auto_auto] justify-between gap-4">
              <Figure label={<T>Reports</T>} value={profile.posts} />
              <Figure label={<T>Confirmations</T>} value={profile.reputation} />
              <Figure label={<T>NWS-confirmed</T>} value={profile.nwsConfirmed} />
            </div>
            <div className="min-w-0">
              <RankProgress reputation={profile.reputation} tier={tier} nextTier={nextTier} />
            </div>
          </div>
        </Section>

        <Section title={<T>Reports</T>}>
          {showFeed ? (
            <Feed user={profile.username} />
          ) : (
            <p className="text-sm text-ink-2">
              <HiddenFeedNote blocked={iBlocked} separated={separated} displayName={profile.displayName} />
            </p>
          )}
        </Section>
      </Sections>
    </SubpageShell>
  );
}
