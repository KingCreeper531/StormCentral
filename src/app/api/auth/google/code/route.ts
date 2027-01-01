import { appPage } from "@/lib/auth/app-page";
import { DIGITS } from "@/lib/auth/app-trip";
import { readBriefCookie } from "@/lib/auth/session";

/** The six digits once more, for a phone that threw the page away while its owner was in the app. */
export async function GET(req: Request) {
  const digits = (await readBriefCookie(DIGITS)) ?? "";
  return appPage(req, /^\d{6}$/.test(digits) ? { digits } : { problem: "late" });
}
