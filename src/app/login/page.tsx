import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInPage } from "@/components/sign-in/page";
import { SignIn } from "@/components/sign-in/sign-in";
import { passkeyMode } from "@/lib/auth/passkeys";
import { COMMUNITY_ENABLED } from "@/lib/platform";

export const metadata: Metadata = { title: "Sign in", alternates: { canonical: "/login" } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (COMMUNITY_ENABLED) {
    // A page can't keep anything in the browser by itself: the route can, and comes back here.
    const { try: what } = await searchParams;
    if ((what === "passkeys" || what === "off") && passkeyMode() === "try") redirect(`/api/auth/passkey/try${what === "off" ? "?off" : ""}`);
  }
  return (
    <SignInPage>
      <SignIn />
    </SignInPage>
  );
}
