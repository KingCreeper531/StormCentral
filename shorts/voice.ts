/**
 * Gives a rendered video its narrator: reads each cue (narration.ts) with a
 * Microsoft neural voice through edge-tts (Andrew by default; no key needed),
 * lays the lines on the video's timeline, mixes them in at YouTube's loudness,
 * and measures every line in the finished file.
 *
 * Microsoft's service hangs up without audio (NoAudioReceived) when a voice is
 * busy, which left a third of the videos from Nov 14 to Dec 23, 2026 silent.
 * It isn't the line or the machine: on a busy evening about half of the
 * requests for Andrew came back empty and none for Brian, from the same
 * address in the same minutes, and any of the lines was read a try or two
 * later. The same request can keep failing for a minute, so each new try asks
 * for it a hair faster or slower. In order:
 *
 *   1. every line a few times with the voice asked for, then with the next one
 *   2. all the voices again after a minute, and after four more
 *   3. a voice that runs on this computer (scripts/offline-voice.sh)
 *
 * One voice reads the whole video. When none can, or a line can't be heard in
 * the result, addVoice throws, and main.ts doesn't post the video.
 */
import { execFile, spawn } from "node:child_process";
import { mkdtempSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { lettersOf, type Cue } from "./narration";

const run = promisify(execFile);
export const DEFAULT_VOICE = "en-US-AndrewNeural";
/** Tried in this order when the voice asked for is busy: the closest one first. */
export const BACKUP_VOICES = ["en-US-AndrewMultilingualNeural", "en-US-BrianNeural", "en-US-BrianMultilingualNeural"];
/** The voice on this computer, for when the service has none. */
export const OFFLINE_VOICE = "offline";

/** How long to try before the voice on this computer reads it; all in seconds. */
export interface Patience {
  /** The wait before each round through the voices. */
  rounds: number[];
  /** The wait before each try of a line. */
  tries: number[];
  /** No more asking the service after this long. */
  limit: number;
}
export const USUAL: Patience = { rounds: [0, 60, 240], tries: [0, 4, 12], limit: 1200 };
/** A tornado emergency can't wait for a busy service. */
export const BREAKING: Patience = { rounds: [0], tries: [0, 2], limit: 45 };

/** The speed asked for at each try of a line, percent: other requests to the service, the same to the ear. */
const SPEEDS = [0, 1, -1, 2, -2];
/** Silence kept between two lines when the first runs past the second's start. */
const GAP = 0.4;
/** A line may start this long after its cue (seconds) before the ones before it are sped up... */
const LATE = 0.5;
/** ...by this much at most, which still sounds natural. */
export const MAX_TEMPO = 1.15;
/** Later than this, the picture and the words don't belong together any more. */
const TOO_LATE = 1.2;
/** A line as loud as the others is well above this on average in the finished file (dB; they come out between -13 and -17). */
export const QUIET_DB = -25;
/** The same for a voice's own file (they come between -18 and -25): one that's softer is asked for again. */
const SOFT_DB = -32;
/** The pauses in the voices' own files are quieter than this. */
const INAUDIBLE_DB = -50;

export const seconds = async (file: string) =>
  Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file])).stdout.trim());

/** Shorter than this (seconds) can't be the whole line read aloud: the fastest of 224 lines took 0.042 a letter, half a line about 0.03. */
export const tooShort = (text: string) => lettersOf(text) * 0.035;

// ── Laying the lines on the timeline ────────────────────────────────────────

/** When each line starts: at its cue, or just after the line before it ends, whichever is later. */
export function layout(cues: Cue[], lengths: number[]): number[] {
  let end = 0;
  return cues.map((c, i) => {
    const start = Math.max(c.at, i ? end + GAP : 0);
    end = start + lengths[i]!;
    return start;
  });
}

/** How much faster each line has to be played (1 to MAX_TEMPO) for the next one to start with its picture, and the last to end in time. */
export function tempos(cues: Cue[], lengths: number[], total: number): number[] {
  let end = 0;
  return cues.map((c, i) => {
    const start = Math.max(c.at, i ? end + GAP : 0);
    const next = cues[i + 1];
    const room = Math.min(next ? next.at + LATE - GAP : total, total) - start;
    const tempo = room > 0 ? Math.min(MAX_TEMPO, Math.max(1, lengths[i]! / room)) : MAX_TEMPO;
    end = start + lengths[i]! / tempo;
    return tempo;
  });
}

/**
 * Which rewritten line (script.ts) to put back to its plain wording when the
 * narration doesn't keep up with the pictures, or runs past the end: of the
 * ones that would get shorter and come before the line that's late, the one
 * that overruns its slot the most, or -1 when it all fits or no swap helps.
 */
export function longestRewrite(cues: Cue[], lengths: number[], total: number): number {
  const quick = tempos(cues, lengths, total);
  const played = lengths.map((l, i) => l / quick[i]!);
  const starts = layout(cues, played);
  // Only what comes before a late line can make it earlier.
  const late = starts.at(-1)! + played.at(-1)! > total + 0.01 ? cues.length : starts.findLastIndex((s, i) => s - cues[i]!.at > TOO_LATE);
  let worst = -1;
  let over = -Infinity;
  cues.forEach((c, i) => {
    const slot = (cues[i + 1]?.at ?? total) - c.at;
    if (i < late && c.plain && lettersOf(c.plain) < lettersOf(c.text) && lengths[i]! - slot > over) [worst, over] = [i, lengths[i]! - slot];
  });
  return worst;
}

// ── Reading them ────────────────────────────────────────────────────────────

export interface Clip {
  file: string;
  /** Seconds until the last word has been said (the service adds most of a second of silence). */
  length: number;
}
/** Reads one line with one voice, `speed` percent faster than usual; throws when the voice gives no audio. */
export type Reader = (text: string, voice: string, speed: number) => Promise<Clip>;

type Sleep = (seconds: number) => Promise<unknown>;

/**
 * Every line read by one voice, long rewrites put back to their plain wording until it all fits in `total` seconds.
 * Lines that fail are tried again after the others, unless the voice failed more of them than it read: it's down for now.
 */
async function readWith(voice: string, lines: Cue[], total: number, read: Reader, tries: number[], sleep: Sleep): Promise<{ cues: Cue[]; clips: Clip[] }> {
  const cues = [...lines];
  const clips: Clip[] = [];
  const fill = async (wanted: number[]) => {
    let missing = wanted;
    let error: unknown;
    for (const [n, pause] of tries.entries()) {
      if (pause) await sleep(pause);
      const failed: number[] = [];
      for (const [asked, i] of missing.entries()) {
        try {
          clips[i] = await read(cues[i]!.text, voice, SPEEDS[n % SPEEDS.length]!);
        } catch (err) {
          error = err;
          failed.push(i);
          if (!n && failed.length >= 2 && failed.length * 2 > asked + 1) throw err;
        }
      }
      missing = failed;
      if (!missing.length) return;
    }
    throw error;
  };
  await fill(cues.map((_, i) => i));
  const longest = () => longestRewrite(cues, clips.map((c) => c.length), total);
  for (let i = longest(); i >= 0; i = longest()) {
    console.log(`  Too long to fit; back to the plain line: ${cues[i]!.text}`);
    cues[i] = { at: cues[i]!.at, text: cues[i]!.plain! };
    await fill([i]);
  }
  return { cues, clips };
}

/** The last line of an error: Python's own message, without the traceback. */
const reason = (err: unknown) => (err instanceof Error ? err.message : String(err)).trim().split("\n").at(-1)!.slice(0, 200);

interface Reading {
  voices: string[];
  patience?: Patience;
  sleep?: Sleep;
  now?: () => number;
}

/** The narration read by the first voice that manages every line (one voice for the whole video). */
export async function readLines(
  lines: Cue[],
  total: number,
  read: Reader,
  { voices, patience = USUAL, sleep = (s) => new Promise((r) => setTimeout(r, s * 1000)), now = Date.now }: Reading,
): Promise<{ voice: string; cues: Cue[]; clips: Clip[] }> {
  const over = now() + patience.limit * 1000;
  let last: unknown;
  // Lines a voice has read are kept for its next turn, so each try only asks for what's missing.
  const done = new Map<string, Clip>();
  const kept: Reader = async (text, voice, speed) => {
    const key = `${voice}\n${text}`;
    const had = done.get(key);
    if (had) return had;
    if (voice !== OFFLINE_VOICE && now() >= over) throw new Error("the voice service took too long");
    const clip = await read(text, voice, speed);
    done.set(key, clip);
    return clip;
  };
  const turn = async (voice: string, tries: number[]) => {
    try {
      return { voice, ...(await readWith(voice, lines, total, kept, tries, sleep)) };
    } catch (err) {
      last = err;
      console.log(`  ${voice} didn't read it all: ${reason(err)}`);
      return null;
    }
  };
  const online = voices.filter((v) => v !== OFFLINE_VOICE);
  // Without edge-tts on this computer there's nothing to wait for.
  const missing = () => (last as { code?: unknown } | undefined)?.code === "ENOENT";
  for (const wait of online.length ? patience.rounds : []) {
    if (missing() || now() + wait * 1000 >= over) break;
    if (wait) {
      console.log(`  Every voice is busy; trying again in ${wait} s.`);
      await sleep(wait);
    }
    for (const voice of online) {
      if (missing() || now() >= over) break;
      const got = await turn(voice, patience.tries);
      if (got) return got;
    }
  }
  const got = await turn(OFFLINE_VOICE, [0]);
  if (got) return got;
  throw new Error(`No voice could read it: ${reason(last)}`);
}

const OFFLINE = "scripts/offline-voice.sh";

/** Fetches the voice on this computer (about 340 MB) in the background, so it's there when it's needed soon (breaking news). */
export function readyOffline() {
  spawn("bash", [OFFLINE], { stdio: "ignore", detached: true })
    .on("error", () => {})
    .unref();
}

/** Reads `texts` on this computer, all at once because starting takes longer than reading: `dir`/0.wav, 1.wav... */
async function readOffline(texts: string[], dir: string): Promise<void> {
  const p = run("bash", [OFFLINE, dir], { timeout: 1_500_000, maxBuffer: 1 << 24 });
  p.child.stdin!.on("error", () => {});
  p.child.stdin!.end(texts.map((t) => `${t.replace(/\s+/g, " ").trim()}\n`).join(""));
  const { stderr } = await p;
  if (stderr.trim()) console.log(stderr.trim().replace(/^/gm, "  "));
}

// ── Measuring the result ────────────────────────────────────────────────────

const RATE = 16_000;

/** The mean loudness (dB) of `length` seconds of `sound` from `start`; -Infinity for silence, or past its end. */
export function level(sound: Int16Array, start: number, length: number, rate = RATE): number {
  const from = Math.round(start * rate);
  const to = Math.round((start + length) * rate);
  let sum = 0;
  for (let i = from; i < Math.min(to, sound.length); i++) sum += (sound[i]! / 32768) ** 2;
  // Over the whole stretch, also when the sound ends before it does.
  return to > from ? 10 * Math.log10(sum / (to - from)) : -Infinity;
}

/** Seconds until the last thing that can be heard in `sound` (0 when nothing can). */
export function said(sound: Int16Array, rate = RATE): number {
  const step = Math.round(rate / 50);
  for (let to = sound.length; to > 0; to -= step) if (level(sound, Math.max(0, to - step) / rate, step / rate, rate) > INAUDIBLE_DB) return to / rate;
  return 0;
}

/** A file's sound as anyone will hear it, decoded (empty when it has none). */
export async function soundOf(file: string): Promise<Int16Array> {
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"], {
    encoding: "buffer",
    maxBuffer: 1 << 28,
  }).catch(() => ({ stdout: Buffer.alloc(0) }));
  return new Int16Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + (stdout.length & ~1)));
}

// ── All of it ───────────────────────────────────────────────────────────────

/**
 * Adds the narration to `video` in place; returns the lines as read (a rewrite that didn't fit is back to its plain
 * line) with when each is heard. Throws, leaving the video as it was, when it can't: no script, no voice, or a line
 * that can't be heard in the result.
 */
export async function addVoice(video: string, lines: Cue[], voice = DEFAULT_VOICE, patience = USUAL): Promise<Cue[]> {
  if (!lines.length) throw new Error("The narrator has nothing to read");
  const dir = mkdtempSync(join(tmpdir(), "voice-"));
  try {
    const total = await seconds(video);
    let n = 0;
    const offline = new Map<string, string>();
    const file = async (text: string, v: string, speed: number) => {
      if (v !== OFFLINE_VOICE) {
        const out = join(dir, `${n++}.mp3`);
        // edge-tts itself tries three times when the service hangs up.
        await run("edge-tts", ["--voice", v, `--rate=${speed < 0 ? "" : "+"}${speed}%`, "--text", text, "--write-media", out], { timeout: Math.min(30, patience.limit / 3) * 1000 });
        return out;
      }
      if (!offline.has(text)) {
        const texts = [...new Set([text, ...lines.map((l) => l.text)])].filter((t) => !offline.has(t));
        const to = mkdtempSync(join(dir, "offline-"));
        await readOffline(texts, to);
        texts.forEach((t, i) => offline.set(t, join(to, `${i}.wav`)));
      }
      return offline.get(text)!;
    };
    const read: Reader = async (text, v, speed) => {
      const clip = await file(text, v, speed);
      const sound = await soundOf(clip);
      const length = said(sound);
      // The service now and then sends back a fraction of a second for a whole line.
      if (length < tooShort(text)) throw new Error(`It came back ${length.toFixed(1)} s long: ${text}`);
      if (level(sound, 0, length) < SOFT_DB) throw new Error(`It came back too quiet: ${text}`);
      return { file: clip, length };
    };
    const got = await readLines(lines, total, read, { voices: voice === OFFLINE_VOICE ? [voice] : [...new Set([voice, ...BACKUP_VOICES])], patience });
    const { cues, clips } = got;
    if (got.voice !== voice) console.log(`::warning::${voice} was busy, so ${got.voice === OFFLINE_VOICE ? "the backup voice" : got.voice} reads this one.`);
    const tempo = tempos(cues, clips.map((c) => c.length), total);
    const lengths = clips.map((c, i) => c.length / tempo[i]!);
    const starts = layout(cues, lengths);
    // A last line that needs longer than the video isn't cut off: the last picture stays up until it's read.
    const end = starts.at(-1)! + lengths.at(-1)!;
    const hold = end > total + 0.05 ? end + 0.5 - total : 0;
    if (hold) console.log(`::warning::The last line ends ${(end - total).toFixed(1)} s after the video does, so its last picture stays up for it.`);

    const placed = starts.map((s, i) => `[${i + 1}:a]${tempo[i]! > 1.001 ? `atempo=${tempo[i]!.toFixed(4)},` : ""}adelay=delays=${Math.round(s * 1000)}:all=1[a${i}]`);
    const mix = `${cues.map((_, i) => `[a${i}]`).join("")}amix=inputs=${cues.length}:normalize=0:dropout_transition=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000,apad[voice]`;
    const tmp = join(dir, "out.mp4");
    await run("ffmpeg", [
      "-v", "error", "-y", "-i", video, ...clips.flatMap((c) => ["-i", c.file]),
      "-filter_complex", [...placed, mix, ...(hold ? [`[0:v]tpad=stop_mode=clone:stop_duration=${hold.toFixed(2)}[picture]`] : [])].join(";"),
      // Drawn on as in render.ts, or the pictures as they are.
      ...(hold ? ["-map", "[picture]", "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p"] : ["-map", "0:v", "-c:v", "copy"]),
      "-map", "[voice]", "-c:a", "aac", "-b:a", "160k", "-t", String(total + hold), "-movflags", "+faststart", tmp,
    ]);

    // What counts is what's heard in the finished file.
    const sound = await soundOf(tmp);
    const heard = starts.map((s, i) => level(sound, s, lengths[i]!));
    cues.forEach((c, i) => {
      const line = `${starts[i]!.toFixed(1)}–${(starts[i]! + lengths[i]!).toFixed(1)} s  ${heard[i]!.toFixed(0)} dB  ${c.text}`;
      const late = starts[i]! - c.at;
      console.log(late > TOO_LATE ? `::warning::${late.toFixed(1)} s behind its picture: ${line}` : `  ${line}`);
    });
    const silent = cues.filter((_, i) => !(heard[i]! >= QUIET_DB));
    if (silent.length) throw new Error(`${silent.length} of ${cues.length} lines can't be heard in the finished video, the first: ${silent[0]!.text}`);
    renameSync(tmp, video);
    return cues.map((c, i) => ({ ...c, at: Math.round(starts[i]! * 10) / 10 }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
