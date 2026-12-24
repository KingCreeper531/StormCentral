import { useState } from "react";
import { textProblem, type TextProblem } from "@/lib/pro/layers/text";

/**
 * Text that a layer can only hold when it's fine: its name and its legend's.
 * What isn't taken stays in the field with the reason next to it, and the
 * layer keeps what it had before the typing began.
 */
export function useCheckedText(value: string, most: number, onChange: (text: string) => void, needed = false): { text: string; problem: TextProblem | null; props: React.InputHTMLAttributes<HTMLInputElement> } {
  const [typing, setTyping] = useState<{ text: string; before: string } | null>(null);
  const text = typing?.text ?? value;
  const problem = textProblem(text, most);
  const refused = !!problem || (needed && !text.trim());
  return {
    text,
    problem,
    props: {
      type: "text",
      maxLength: most,
      autoComplete: "off",
      spellCheck: false,
      "aria-invalid": refused || undefined,
      onChange: (e) => {
        const next = e.target.value.replace(/"/g, "'");
        const before = typing?.before ?? value;
        setTyping({ text: next, before });
        const taken = !textProblem(next, most) && (!needed || !!next.trim()) ? next.replace(/\s+/g, " ").trim() : before;
        if (taken !== value) onChange(taken);
      },
      onBlur: () => {
        if (!problem) setTyping(null);
      },
    },
  };
}
