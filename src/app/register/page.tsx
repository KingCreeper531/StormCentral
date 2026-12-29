import type { Metadata } from "next";
import { SignInPage } from "@/components/sign-in/page";
import { CreateAccount } from "@/components/sign-in/sign-in";

export const metadata: Metadata = { title: "Create account", alternates: { canonical: "/register" } };

export default function RegisterPage() {
  return (
    <SignInPage long>
      <CreateAccount />
    </SignInPage>
  );
}
