/**
 * Gives a rendered Short its narrator: speaks each cue (narration.ts) with a
 * Microsoft neural voice through edge-tts (Andrew by default; no key needed),
 * lays the lines on the video's timeline and mixes them in at YouTube's
 * loudness.
 *
 * The voice service drops some voices for minutes at a time when it's busy
 * (NoAudioReceived): from Nov 14 to Dec 22, 2026, a third of the videos went
 * up silent, all of them made between 9 AM and 3 PM Eastern. So a video that
 * one voice can't read is read by the next one, then all of them again after
 * a wait, then by a voice on this computer (scripts/offline-voice.sh). When
 * even that fails, addVoice throws, and main.ts doesn't post the video.
 */
import { execFile } from "node:child_process";
import { mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Cue } from "./narration";

const run = promisify(execFile);
export const DEFAULT_VOICE = "en-US-AndrewNeural";
/** Tried in this order when the voice asked for is busy: the closest one first. */
export const BACKUP_VOICES = ["en-US-AndrewMultilingualNeural", "en-US-BrianNeural", "en-US-BrianMultilingualNeural"];
/** The voice on this computer, for when the service has none. */
export const OFFLINE_VOICE = "offline";
/** Seconds to wait before each round through the voices. Breaking news waits less (main.ts). */
export const WAITS = [0, 60, 240];
/** Silence kept between two lines when the first runs past the second's start. */
const GAP = 0.25;
/** A narrated video is far louder than this on average (dB; about -16 after the mix). */
const SILENT_DB = -45;

export const seconds = async (file: string) =>
  Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file])).stdout.trim());

/** Reads `text` into the file `out`. */
async function speak(text: string, voice: string, out: string) {
  if (voice === OFFLINE_VOICE) {
    const { stderr } = await run("bash", ["scripts/offline-voice.sh", text, out], { timeout: 900_000 });
    if (stderr.trim()) console.log(stderr.trim().replace(/^/gm, "  "));
  }
  // edge-tts tries three times itself when the service hangs up without audio.
  else await run("edge-tts", ["--voice", voice, "--text", text, "--write-media", out], { timeout: 60_000 });
}

/** Shorter than this (seconds) can't be the whole line read aloud: about a third of the narrator's pace. */
export const tooShort = (text: string) => text.split(/\s+/).filter(Boolean).length * 0.12;

/** When each line starts: at its cue, or just after the line before it ends, whichever is later. */
export function layout(cues: Cue[], lengths: number[]): number[] {
  let end = 0;
  return cues.map((c, i) => {
    const start = Math.max(c.at, i ? end + GAP : 0);
    end = start + lengths[i]!;
    return start;
  });
}

/**
 * Which rewritten line (script.ts) to put back to its plain wording when the
 * narration runs past the end: the one that overruns its slot the most, or -1
 * when it all fits or nothing is left to swap.
 */
export function longestRewrite(cues: Cue[], lengths: number[], total: number): number {
  const starts = layout(cues, lengths);
  if (starts.every((s, i) => s + lengths[i]! <= total)) return -1;
  let worst = -1;
  let over = -Infinity;
  cues.forEach((c, i) => {
    const slot = (cues[i + 1]?.at ?? total) - c.at;
    if (c.plain && lengths[i]! - slot > over) [worst, over] = [i, lengths[i]! - slot];
  });
  return worst;
}

export interface Clip {
  file: string;
  /** Seconds. */
  length: number;
}
/** Reads one line with one voice; throws when the voice gives no audio. */
export type Reader = (text: string, voice: string) => Promise<Clip>;

type Sleep = (seconds: number) => Promise<unknown>;

/**
 * Every line read by one voice, long rewrites put back to their plain wording until it all fits in `total` seconds.
 * A line that fails is tried once more at the end; two failures in a pass mean the voice is down for now.
 */
async function readWith(voice: string, lines: Cue[], total: number, read: Reader, sleep: Sleep): Promise<{ cues: Cue[]; clips: Clip[] }> {
  const cues = [...lines];
  const clips: Clip[] = [];
  let missing = cues.map((_, i) => i);
  for (const pause of [0, 8]) {
    if (pause) await sleep(pause);
    const failed: number[] = [];
    let error: unknown;
    for (const i of missing) {
      try {
        clips[i] = await read(cues[i]!.text, voice);
      } catch (err) {
        error = err;
        if (failed.push(i) >= 2) break;
      }
    }
    if (failed.length && (pause || failed.length >= 2)) throw error;
    missing = failed;
    if (!missing.length) break;
  }
  const longest = () => longestRewrite(cues, clips.map((c) => c.length), total);
  for (let i = longest(); i >= 0; i = longest()) {
    console.log(`  Too long to fit; back to the plain line: ${cues[i]!.text}`);
    cues[i] = { at: cues[i]!.at, text: cues[i]!.plain! };
    clips[i] = await read(cues[i]!.text, voice);
  }
  return { cues, clips };
}

/** The last line of an error: Python's own message, without the traceback. */
const reason = (err: unknown) => (err instanceof Error ? err.message : String(err)).trim().split("\n").at(-1)!.slice(0, 200);

/** The narration read by the first voice that manages every line (one voice for the whole video). */
export async function readLines(
  lines: Cue[],
  total: number,
  read: Reader,
  { voices, waits = WAITS, sleep = (s) => new Promise((r) => setTimeout(r, s * 1000)) }: { voices: string[]; waits?: number[]; sleep?: Sleep },
): Promise<{ voice: string; cues: Cue[]; clips: Clip[] }> {
  // Lines a voice has read are kept for its next turn, so each try only asks for what's missing.
  const done = new Map<string, Clip>();
  const kept: Reader = async (text, voice) => {
    const key = `${voice}\n${text}`;
    const clip = done.get(key) ?? (await read(text, voice));
    done.set(key, clip);
    return clip;
  };
  const online = voices.filter((v) => v !== OFFLINE_VOICE);
  const turns = [...(online.length ? waits.flatMap((wait) => online.map((voice, i) => ({ voice, wait: i ? 0 : wait }))) : []), { voice: OFFLINE_VOICE, wait: 0 }];
  let last: unknown;
  for (const { voice, wait } of turns) {
    if (wait) {
      console.log(`  Every voice is busy; trying again in ${wait} s.`);
      await sleep(wait);
    }
    try {
      return { voice, ...(await readWith(voice, lines, total, kept, sleep)) };
    } catch (err) {
      last = err;
      console.log(`  ${voice} didn't read it all: ${reason(err)}`);
    }
  }
  throw new Error(`No voice could read it: ${reason(last)}`);
}

/** The average loudness of a file's sound, dB; -Infinity without any. */
export async function loudness(file: string): Promise<number> {
  const { stderr } = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-map", "0:a?", "-af", "volumedetect", "-f", "null", "-"], { maxBuffer: 1 << 24 }).catch((err: { stderr?: string }) => ({ stderr: err.stderr ?? "" }));
  const db = /mean_volume: (-?[\d.]+) dB/.exec(stderr)?.[1];
  return db == null ? -Infinity : Number(db);
}

/**
 * Adds the narration to `video` in place; returns the lines as read (a rewrite that didn't fit is back to its plain
 * line). Throws, leaving the video as it was, when it can't: no script, no voice, or no sound in the result.
 */
export async function addVoice(video: string, lines: Cue[], voice = DEFAULT_VOICE, waits = WAITS): Promise<Cue[]> {
  if (!lines.length) throw new Error("The narrator has nothing to read");
  const dir = mkdtempSync(join(tmpdir(), "voice-"));
  try {
    const total = await seconds(video);
    let n = 0;
    const read: Reader = async (text, v) => {
      const file = join(dir, `${n++}.${v === OFFLINE_VOICE ? "wav" : "mp3"}`);
      // The voice service now and then sends back a clip of a fraction of a second for a whole line (the Winter
      // Outlook test lost one that way): say it again.
      for (let attempt = 1; ; attempt++) {
        await speak(text, v, file);
        const length = await seconds(file);
        if (length >= tooShort(text)) return { file, length };
        if (attempt >= 3) throw new Error(`It came back ${length.toFixed(1)} s long: ${text}`);
      }
    };
    const got = await readLines(lines, total, read, { voices: voice === OFFLINE_VOICE ? [voice] : [...new Set([voice, ...BACKUP_VOICES])], waits });
    const { cues, clips } = got;
    if (got.voice !== voice) console.log(`::warning::${voice} was busy, so ${got.voice} reads this one.`);
    const starts = layout(cues, clips.map((c) => c.length));
    starts.forEach((s, i) => {
      const line = `${s.toFixed(1)}–${(s + clips[i]!.length).toFixed(1)} s  ${cues[i]!.text}`;
      console.log(s + clips[i]!.length > total ? `::warning::Cut off at the end: ${line}` : `  ${line}`);
    });

    const delays = starts.map((s, i) => `[${i + 1}:a]adelay=delays=${Math.round(s * 1000)}:all=1[a${i}]`);
    const mix = `${cues.map((_, i) => `[a${i}]`).join("")}amix=inputs=${cues.length}:normalize=0:dropout_transition=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,apad[voice]`;
    const tmp = join(dir, "out.mp4");
    await run("ffmpeg", [
      "-v", "error", "-y", "-i", video, ...clips.flatMap((c) => ["-i", c.file]),
      "-filter_complex", [...delays, mix].join(";"),
      "-map", "0:v", "-map", "[voice]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-t", String(total), "-movflags", "+faststart", tmp,
    ]);
    const db = await loudness(tmp);
    if (db < SILENT_DB) throw new Error(`The narrated video is silent (${db} dB)`);
    renameSync(tmp, video);
    return cues;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
