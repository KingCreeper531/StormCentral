import { Globe } from "lucide-react";
import type { OpeningModel } from "@/hooks/use-opening";
import { WorldPart } from "../opening/world-part";

/** Above a page that calls hours good, outside the US and Canada: what that country warns of, as on Daily, and where no country's warnings are in our lists, that. */
export function NobodyWarns({ model }: { model: OpeningModel }) {
  const { notice, world } = model.opening;
  const lines = notice?.about === "uncovered" && (
    <div className="mb-5 flex items-start gap-2.5 text-[0.90625rem] leading-[1.1875rem]">
      <Globe className="mt-0.5 size-[1.3125rem] shrink-0" aria-hidden />
      <p className="min-w-0 break-words">
        <b className="block font-semibold">{notice.title}</b>
        <span className="text-ink-2">{notice.detail}</span>
        {notice.link && (
          <a href={notice.link.href} target="_blank" rel="noopener noreferrer" className="block w-fit font-semibold underline underline-offset-2 pointer-coarse:py-2.5">
            {notice.link.label}
          </a>
        )}
      </p>
    </div>
  );
  return world ? <WorldPart is="place" model={model} bar className="mb-5 border-t-0 pt-0" otherwise={lines} /> : lines || null;
}
