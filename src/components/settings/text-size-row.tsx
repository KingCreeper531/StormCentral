"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { setTextSize, type TextSize, textSize } from "@/lib/text-size";
import { Segmented } from "../ui/segmented";
import { Row } from "./row";

/** Comes after the page's first drawing, so what the page has can be read at once. */
export function TextSizeRow() {
  const t = useT();
  const [size, setSize] = useState(textSize);
  return (
    <Row label={t("Text size")}>
      <Segmented<TextSize>
        ariaLabel={t("Text size")}
        stretch
        value={size}
        onChange={(to) => {
          setTextSize(to);
          setSize(to);
        }}
        options={[
          { value: "normal", label: t("Normal") },
          { value: "large", label: t("Large") },
          { value: "larger", label: t("Larger") },
        ]}
      />
    </Row>
  );
}
