import { describe, expect, it } from "vitest";
import type { Cue } from "./narration";
import { OFFLINE_VOICE, readLines, type Reader } from "./voice";

const LINES: Cue[] = [
  { at: 0, text: "Severe storms are possible today." },
  { at: 5, text: "Is your town in it?" },
  { at: 8, text: "And large hail, up to 15 percent." },
];
const VOICES = ["andrew", "brian"];

/** A voice service: `down(voice, text, nth try)` says when it hangs up without audio. */
function service(down: (voice: string, text: string, n: number) => boolean) {
  const asked: string[] = [];
  const waited: number[] = [];
  const tries = new Map<string, number>();
  const read: Reader = async (text, voice) => {
    asked.push(voice);
    const n = (tries.get(voice + text) ?? 0) + 1;
    tries.set(voice + text, n);
    if (down(voice, text, n)) throw new Error("Traceback\nedge_tts.exceptions.NoAudioReceived: No audio was received.");
    return { file: `${voice}-${asked.length}.mp3`, length: 1.5 };
  };
  const go = (lines = LINES, total = 20) => readLines(lines, total, read, { voices: VOICES, sleep: async (s) => void waited.push(s) });
  return { asked, waited, go };
}

describe("reading the narration", () => {
  it("uses the usual voice when it works", async () => {
    const s = service(() => false);
    const r = await s.go();
    expect(r.voice).toBe("andrew");
    expect(r.clips).toHaveLength(3);
    expect(s.asked).toHaveLength(3);
    expect(s.waited).toEqual([]);
  });

  it("asks again for one line that came back without audio, not for the others", async () => {
    const s = service((v, text, n) => v === "andrew" && text.startsWith("Is your") && n === 1);
    expect((await s.go()).voice).toBe("andrew");
    expect(s.asked).toHaveLength(4);
  });

  it("has the whole video read by the next voice when the first is busy (Dec 22, 2026's outlook went up silent)", async () => {
    const s = service((v, text) => v === "andrew" && text.startsWith("Is your"));
    const r = await s.go();
    expect(r.voice).toBe("brian");
    expect(r.clips.every((c) => c.file.startsWith("brian"))).toBe(true);
  });

  it("waits and tries again when every voice is busy, keeping the lines it has", async () => {
    let round = 0;
    const s = service((v, text) => text.startsWith("And large") && !(v === "andrew" && round++ >= 2));
    const r = await s.go();
    expect(r.voice).toBe("andrew");
    expect(s.waited).toContain(60);
    expect(s.asked.filter((v) => v === "andrew")).toHaveLength(5);
  });

  it("reads it on this computer when the service stays down", async () => {
    const s = service((v) => v !== OFFLINE_VOICE);
    const r = await s.go();
    expect(r.voice).toBe(OFFLINE_VOICE);
    expect(r.clips).toHaveLength(3);
    expect(s.waited.filter((w) => w >= 60)).toEqual([60, 240]);
  });

  it("fails instead of leaving a line out when nothing can read it", async () => {
    await expect(service(() => true).go()).rejects.toThrow("No voice could read it: edge_tts.exceptions.NoAudioReceived");
  });

  it("puts a rewrite that runs past the end back to its plain line", async () => {
    const s = service(() => false);
    const r = await s.go([LINES[0]!, { at: 5, text: "A much longer way to say it.", plain: "Short." }], 6);
    expect(r.cues[1]!.text).toBe("Short.");
  });
});
