"use client";

import Link from "@/components/ui/link";
import { useT } from "@/lib/i18n/use-t";

/** Why something is off for a visitor who isn't signed in, with the way to sign in and come back. */
export function SignInNote({ children, next }: { children: React.ReactNode; /** Where to come back to. */ next: string }) {
  const t = useT();
  return (
    <>
      {children}{" "}
      {/* Padding on an inline link: a finger-sized target that doesn't push the lines around it apart. */}
      <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-medium text-ink underline pointer-coarse:py-3.5">
        {t("Sign in")}
      </Link>
    </>
  );
}
