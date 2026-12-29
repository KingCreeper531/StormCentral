import type { Metadata } from "next";
import { SignInPage } from "@/components/sign-in/page";
import { ForgotPassword } from "@/components/sign-in/sign-in";

export const metadata: Metadata = { title: "Reset your password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <SignInPage>
      <ForgotPassword />
    </SignInPage>
  );
}
