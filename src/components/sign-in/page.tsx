import { connection } from "next/server";
import { googleConfig } from "@/lib/auth/google";
import { passkeysHere } from "@/lib/auth/passkeys";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { mailConfigured } from "@/lib/server/mailer";
import { CommunityUnavailable } from "../community/community-unavailable";
import { SubpageShell } from "../shell/subpage-shell";
import { SignInLayout } from "./layout";
import { WaysProvider } from "./steps";

/** Around every page of signing in. A build without a server has no accounts, and says so. */
export async function SignInPage({ children, long }: { children: React.ReactNode; long?: boolean }) {
  if (!COMMUNITY_ENABLED)
    return (
      <SubpageShell width="max-w-md">
        <CommunityUnavailable />
      </SubpageShell>
    );
  // Which buttons there are is up to this server's keys, not to the machine that built the app.
  await connection();
  return (
    <SubpageShell edges>
      <WaysProvider value={{ google: googleConfig() !== null, code: mailConfigured(), passkeys: (await passkeysHere())?.origin ?? null }}>
        <SignInLayout long={long}>{children}</SignInLayout>
      </WaysProvider>
    </SubpageShell>
  );
}
