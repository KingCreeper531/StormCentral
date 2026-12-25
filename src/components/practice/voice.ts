import type { Translator } from "@/lib/i18n/core";
import { spoken } from "@/lib/practice/timeline";

/**
 * The practice's only sound: the device's own voice, never a tone or a siren. Only voices that are on the device, so
 * no text goes to anyone. The word "practice" comes first in every sentence (`spoken`).
 */
const synth = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);
const voiceFor = (lang: string) => synth()?.getVoices().find((v) => v.localService && v.lang.toLowerCase().startsWith(lang)) ?? null;

export const hasVoice = (lang: string) => voiceFor(lang) != null;

/** Some browsers find their voices only after a moment. */
export function onVoices(changed: () => void): () => void {
  const s = synth();
  s?.addEventListener?.("voiceschanged", changed);
  return () => s?.removeEventListener?.("voiceschanged", changed);
}

export function sayAloud(t: Translator, line: string) {
  const voice = voiceFor(t.lang);
  if (!voice) return;
  hush();
  const words = new SpeechSynthesisUtterance(spoken(t, line));
  words.voice = voice;
  words.lang = voice.lang;
  synth()!.speak(words);
}

export const hush = () => synth()?.cancel();
