import { COMMUNITY_ENABLED } from "@/lib/platform";
import { CommunityUnavailable } from "../community/community-unavailable";
import { SubpageShell } from "../shell/subpage-shell";
import { SignInLayout } from "./layout";

/** Around every page of signing in. A build without a server has no accounts, and says so. */
export function SignInPage({ children, long }: { children: React.ReactNode; long?: boolean }) {
  if (!COMMUNITY_ENABLED)
    return (
      <SubpageShell width="max-w-md">
        <CommunityUnavailable />
      </SubpageShell>
    );
  return (
    <SubpageShell edges>
      <SignInLayout long={long}>{children}</SignInLayout>
    </SubpageShell>
  );
}
