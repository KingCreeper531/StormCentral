import type { Metadata } from "next";
import { SignInPage } from "@/components/sign-in/page";
import { SignIn } from "@/components/sign-in/sign-in";

export const metadata: Metadata = { title: "Sign in", alternates: { canonical: "/login" } };

export default function LoginPage() {
  return (
    <SignInPage>
      <SignIn />
    </SignInPage>
  );
}
