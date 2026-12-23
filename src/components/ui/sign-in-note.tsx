"use client";

import Link from "next/link";
import { useT } from "@/lib/i18n/use-t";

/** Why something is off for a visitor who isn't signed in, with the way to sign in and come back. */
export function SignInNote({ children, next }: { children: React.ReactNode; /** Where to come back to. */ next: string }) {
  const t = useT();
  return (
    <>
      {children}{" "}
      <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-medium text-ink underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
        {t("Sign in")}
      </Link>
    </>
  );
}
