"use client";

import { Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Note } from "@/lib/addons/look";
import { AddonError, type ThemeAddon } from "@/lib/addons/manifest";
import { readCss } from "@/lib/addons/own-css";
import { readTheme, themeFile } from "@/lib/addons/theme-api";
import { useT } from "@/lib/i18n/use-t";
import { selectActiveTheme, useAddonsStore } from "@/store/addons-store";
import { Button } from "../ui/button";
import { Section } from "../ui/section";

/** A theme to begin with: a little of everything a theme can do. */
const STARTER = `{
  "name": "My theme",
  "base": "light",
  "palette": { "main": "#0b74c4", "glass": "alpha(#ffffff, 82%)" },
  "colors": {
    "canvas": "#dff1fb",
    "ink": "#0c2f4a",
    "ink-2": "#2b4a61",
    "ink-3": "#3d5a70",
    "accent": "darken($main, 15%)",
    "line": "mix($main, #ffffff, 70%)"
  },
  "page": {
    "fill": { "type": "linear", "angle": 180, "stops": ["#9fdcff", "#eefaff", "#c8efb4"] }
  },
  "parts": {
    "panel": { "fill": "$glass", "border": "#ffffff", "shadow": { "y": 6, "blur": 20, "color": "alpha($main, 25%)" } },
    "button": { "fill": "lighten($main, 75%)", "gloss": 0.7, "border": "$main" }
  },
  "corners": { "panel": 14, "control": 8 }
}`;

/** What was being written, for as long as the app is open: the theme can be looked at on every page meanwhile. */
let draft: string | null = null;
let draftCss = "";
function fileOf(t: ThemeAddon) {
  const file = themeFile(t);
  delete file.css;
  return JSON.stringify(file, null, 2);
}
/** Both boxes as one file. Not valid JSON yet: as it stands, and readTheme says what's wrong with it. */
function whole(text: string, css: string): unknown {
  if (!css.trim()) return text;
  try {
    return { ...(JSON.parse(text) as object), css: css.trimEnd().split("\n") };
  } catch {
    return text;
  }
}

/** Write a theme and see it at once (Settings → Add-ons). */
export function ThemeLab() {
  const t = useT();
  const trial = useAddonsStore((s) => s.trial);
  const worn = useAddonsStore(selectActiveTheme);
  const setTrial = useAddonsStore((s) => s.setTrial);
  const install = useAddonsStore((s) => s.install);
  const [text, setText] = useState(draft);
  const [css, setCss] = useState(draftCss);
  const [notes, setNotes] = useState<Note[]>([]);
  const [wrong, setWrong] = useState<Note | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const typed = useRef(false);

  useEffect(() => {
    draft = text;
    draftCss = css;
    if (text == null || !typed.current) return;
    // After a short rest, so a half-written line isn't an error at every letter.
    const id = setTimeout(() => {
      const found: Note[] = [];
      try {
        const made = readTheme(whole(text, css), found);
        if (made.css) readCss(made.css, found);
        setTrial(made);
        setWrong(null);
        setNotes(found);
      } catch (e) {
        setWrong(e instanceof AddonError ? { text: e.text, vars: e.vars } : { text: "Something went wrong. Try again." });
      }
    }, 400);
    return () => clearTimeout(id);
  }, [text, css, setTrial]);

  const write = (next: string | null) => {
    typed.current = true;
    setSaid(null);
    setText(next);
  };
  const begin = (t: ThemeAddon) => {
    setCss(t.css ?? "");
    write(fileOf(t));
  };
  const stop = () => {
    typed.current = false;
    setTrial(null);
    setText(null);
    setCss("");
    setNotes([]);
    setWrong(null);
    setSaid(null);
  };

  return (
    <Section title={t("Make a theme")} subtitle={t("Write it here and see it at once: colors, gradients, gloss, shadows and a page background. It can't run code, and warnings keep their colors.")}>
      {text == null ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => write(STARTER)}>{t("Start with an example")}</Button>
          {worn && <Button onClick={() => begin(worn)}>{t("Start with {name}", { name: worn.name })}</Button>}
        </div>
      ) : (
        <>
          <textarea
            value={text}
            onChange={(e) => write(e.target.value)}
            aria-label={t("The theme's file")}
            aria-invalid={!!wrong}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            rows={18}
            className="block w-full resize-y rounded-[var(--radius-control)] border border-line bg-surface-2 p-3 font-mono text-[0.8125rem] leading-5 text-ink focus:border-line-strong"
          />
          <label className="mt-3 block text-sm text-ink">
            <span className="mb-1.5 block">{t("CSS of its own (optional)")}</span>
            <textarea
              value={css}
              onChange={(e) => {
                typed.current = true;
                setSaid(null);
                setCss(e.target.value);
              }}
              placeholder={".display-num { text-shadow: 0 1px 0 #ffffff; }"}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              rows={6}
              className="block w-full resize-y rounded-[var(--radius-control)] border border-line bg-surface-2 p-3 font-mono text-[0.8125rem] leading-5 text-ink focus:border-line-strong"
            />
          </label>
          <p className="note mt-1">{t("It rests while a red or orange warning is on the screen, and it can't load anything from elsewhere.")}</p>
          <div role="status" className="mt-2 text-sm text-ink-2">
            {wrong ? (
              <p className="text-nogo">{t(wrong.text, wrong.vars)}</p>
            ) : notes.length ? (
              <ul className="list-disc space-y-1 pl-5">
                {notes.slice(0, 12).map((n, i) => (
                  <li key={i}>{t(n.text, n.vars)}</li>
                ))}
              </ul>
            ) : (
              <p>{said ?? (trial ? t("You see it on every page until you close or reload the app. Keep the theme to have it back next time.") : null)}</p>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={!trial || !!wrong}
              onClick={() => {
                if (!trial) return;
                try {
                  install(trial);
                } catch (e) {
                  if (e instanceof AddonError) setWrong({ text: e.text, vars: e.vars });
                  return;
                }
                typed.current = false;
                setSaid(t("Kept as \"{name}\". Put the file on GitHub to share it.", { name: trial.name }));
              }}
            >
              {t("Keep this theme")}
            </Button>
            <Button
              onClick={() => {
                // Without the right to the clipboard nothing was copied, and the text can still be marked by hand.
                const file = whole(text, css);
                navigator.clipboard?.writeText(typeof file === "string" ? file : JSON.stringify(file, null, 2)).then(() => setSaid(t("Copied. Save it as {file}.", { file: "stormcentral.json" })), () => {});
              }}
            >
              <Copy className="size-4" aria-hidden /> {t("Copy the file")}
            </Button>
            <Button variant="ghost" onClick={stop}>
              {trial ? t("Stop and go back") : t("Close")}
            </Button>
          </div>
        </>
      )}
    </Section>
  );
}
