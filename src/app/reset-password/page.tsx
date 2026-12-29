import type { Metadata } from "next";
import { SignInPage } from "@/components/sign-in/page";
import { ResetPassword } from "@/components/sign-in/sign-in";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default function ResetPasswordPage() {
  return (
    <SignInPage>
      <ResetPassword />
    </SignInPage>
  );
}
