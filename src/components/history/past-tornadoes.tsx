"use client";

import { useState } from "react";
import { usePart } from "@/hooks/use-part";
import { useT } from "@/lib/i18n/use-t";
import { Button } from "../ui/button";
import { ErrorNote } from "../ui/misc";
import { Section } from "../ui/section";

const loadList = () => import("./past-tornado-list").then((m) => m.default);

/** The way in from Storm history. The list's code and files only come when somebody asks for them. */
export function PastTornadoes({ place }: { place: { lat: number; lon: number; label: string } }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const { Part: List, failed, retry } = usePart(loadList, open);
  return (
    <Section title={t("Past tornadoes")} subtitle={open ? place.label : undefined}>
      {!open ? (
        <>
          <p className="max-w-[68ch] text-sm text-ink-2">{t("Every tornado in the official record since 2008, with the path the damage survey found where it's in the archive.")}</p>
          <Button className="mt-3" onClick={() => setOpen(true)}>
            {t("Show tornadoes near here")}
          </Button>
        </>
      ) : List ? (
        <List place={place} />
      ) : failed ? (
        <div className="space-y-2">
          <ErrorNote error={new Error("not loaded")} what="the past tornadoes" />
          <Button size="sm" onClick={retry}>{t("Try again")}</Button>
        </div>
      ) : (
        <p role="status" className="text-sm text-ink-2">{t("Loading…")}</p>
      )}
    </Section>
  );
}
