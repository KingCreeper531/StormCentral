import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/button";
import { PAGE_TITLE } from "@/components/ui/section";
import { T } from "@/components/ui/t";
import { cn } from "@/lib/utils";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-sm text-center">
        <p className="font-mono text-sm text-ink-2">404</p>
        <h1 className={cn(PAGE_TITLE, "mt-2")}>
          <T>Page not found</T>
        </h1>
        <p className="mt-2 text-sm text-ink-2">
          <T>The page you’re looking for doesn’t exist.</T>
        </p>
        <Link href="/" className={buttonClass("primary", "md", "mt-6")}>
          <T>Back to Storm Central</T>
        </Link>
      </div>
    </main>
  );
}
