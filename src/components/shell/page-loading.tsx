import { Skeleton } from "../ui/misc";

/** `still`: on a page with the place's warnings at its top (app-shell). It stands still, and what comes in lies over it (globals.css). */
const Boxes = ({ still }: { still?: boolean }) => (
  <div className={still ? "still-boxes" : "grid gap-4 md:grid-cols-3"}>
    <Skeleton className="h-64 md:col-span-2" />
    <Skeleton className="h-64" />
    <Skeleton className="h-40 md:col-span-3" />
  </div>
);
export const ModeLoading = () => <Boxes />;
export const PageLoading = () => <Boxes still />;
