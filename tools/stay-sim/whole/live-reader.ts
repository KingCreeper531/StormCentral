// origin/main's worker.ts, word for word but for the process.
import { sourceOf } from "@v/world/sources"; import { answered, type Answered, type Asked } from "@v/server/world/answered"; import { gather, newMemory, type Memory } from "@v/server/world/gather"; import { keptLists } from "@v/server/world/kept-lists";
export function reader() { const memories = new Map<string, Memory>(); let lists: ReturnType<typeof keptLists> | undefined;
  const answer = async ({ source: id, now, dir, kept }: Asked): Promise<Answered> => { if (dir) lists ??= keptLists(dir); if (kept) return lists?.of(id, now) ?? { source: id, failed: "none kept" }; const source = sourceOf(id)!; let memory = memories.get(id); if (!memory) memories.set(id, (memory = newMemory()));
    try { const got = answered(id, await gather(source, memory, now)); lists?.got(got, now); const unkept = lists?.trouble(); return unkept ? { ...got, unkept } : got; } catch (err) { return { source: id, failed: err instanceof Error ? err.message.slice(0, 200) : "?" }; } };
  return Object.assign(answer, { end: () => {} }); }
