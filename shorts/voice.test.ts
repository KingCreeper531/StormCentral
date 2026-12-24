import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Cue } from "./narration";
import { addVoice, BREAKING, layout, level, longestRewrite, MAX_TEMPO, OFFLINE_VOICE, QUIET_DB, readLines, said, seconds, soundOf, tempos, tooShort, type Patience, type Reader } from "./voice";

const LINES: Cue[] = [
  { at: 0, text: "Severe storms are possible today." },
  { at: 5, text: "Is your town in it?" },
  { at: 8, text: "And large hail, up to 15 percent." },
];
const VOICES = ["andrew", "brian"];

/** A voice service: `down(voice, text, nth try)` says when it hangs up without audio. The clock moves with the waits, and 3 s a try. */
function service(down: (voice: string, text: string, n: number) => boolean) {
  const asked: string[] = [];
  const speeds: number[] = [];
  const waited: number[] = [];
  const tries = new Map<string, number>();
  let clock = 0;
  const read: Reader = async (text, voice, speed) => {
    asked.push(voice);
    speeds.push(speed);
    clock += 3000;
    const n = (tries.get(voice + text) ?? 0) + 1;
    tries.set(voice + text, n);
    if (down(voice, text, n)) throw new Error("Traceback\nedge_tts.exceptions.NoAudioReceived: No audio was received.");
    return { file: `${voice}-${asked.length}.mp3`, length: 1.5 };
  };
  const sleep = async (s: number) => {
    waited.push(s);
    clock += s * 1000;
  };
  const go = (lines = LINES, total = 20, patience?: Patience) => readLines(lines, total, read, { voices: VOICES, patience, sleep, now: () => clock });
  return { asked, speeds, waited, go, took: () => clock / 1000 };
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

  it("asks again for one line that came back without audio, a hair faster, not for the others", async () => {
    // "83 got 6 inches or more." on Dec 23, 2026: the same request kept failing for a minute, another one was read.
    const s = service((v, text, n) => v === "andrew" && text.startsWith("Is your") && n === 1);
    expect((await s.go()).voice).toBe("andrew");
    expect(s.speeds).toEqual([0, 0, 0, 1]);
    expect(s.waited).toEqual([4]);
  });

  it("keeps a voice that drops a line now and then in a long video", async () => {
    const lines = Array.from({ length: 60 }, (_, i) => ({ at: i * 5, text: `Line ${i} of the lesson.` }));
    const s = service((v, text, n) => v === "andrew" && n === 1 && Number(text.split(" ")[1]) % 3 === 2);
    expect((await s.go(lines, 300)).voice).toBe("andrew");
    expect(s.asked).toHaveLength(80);
  });

  it("has the whole video read by the next voice when the first is busy (Dec 22, 2026's outlook went up silent)", async () => {
    const s = service((v) => v === "andrew");
    const r = await s.go();
    expect(r.voice).toBe("brian");
    expect(r.clips.every((c) => c.file.startsWith("brian"))).toBe(true);
    // Two lines without audio say enough.
    expect(s.asked.filter((v) => v === "andrew")).toHaveLength(2);
  });

  it("waits and tries again when every voice is busy, keeping the lines it has", async () => {
    const s = service((v, text, n) => text.startsWith("And large") && !(v === "andrew" && n > 3));
    const r = await s.go();
    expect(r.voice).toBe("andrew");
    expect(s.waited).toContain(60);
    expect(s.asked.filter((v) => v === "andrew")).toHaveLength(6);
  });

  it("reads it on this computer when the service stays down", async () => {
    const s = service((v) => v !== OFFLINE_VOICE);
    const r = await s.go();
    expect(r.voice).toBe(OFFLINE_VOICE);
    expect(r.clips).toHaveLength(3);
    expect(s.waited.filter((w) => w >= 60)).toEqual([60, 240]);
  });

  it("has breaking news read within a minute, whatever the service does", async () => {
    for (const down of [(v: string) => v !== OFFLINE_VOICE, (v: string, text: string) => v !== OFFLINE_VOICE && text.startsWith("And large")]) {
      const s = service(down);
      expect((await s.go(LINES, 20, BREAKING)).voice).toBe(OFFLINE_VOICE);
      expect(s.took()).toBeLessThan(60);
    }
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

describe("keeping the words with the pictures", () => {
  const cues = [{ at: 0, text: "a" }, { at: 4, text: "b" }, { at: 8, text: "c" }];
  const starts = (lengths: number[], total: number) => {
    const quick = tempos(cues, lengths, total);
    return layout(cues, lengths.map((l, i) => l / quick[i]!));
  };

  it("leaves lines that fit as they were read", () => {
    expect(tempos(cues, [3, 3, 3], 12)).toEqual([1, 1, 1]);
    expect(starts([3, 3, 3], 12)).toEqual([0, 4, 8]);
  });

  it("plays a slower voice's long line a little faster, so the next one starts with its picture", () => {
    const [first] = tempos(cues, [4.5, 3, 3], 12);
    expect(first).toBeGreaterThan(1);
    expect(first).toBeLessThan(MAX_TEMPO);
    expect(starts([4.5, 3, 3], 12)[1]! - 4).toBeLessThanOrEqual(0.51);
    // Never so fast that it sounds rushed.
    expect(tempos(cues, [9, 3, 3], 12)[0]).toBe(MAX_TEMPO);
    // The last one ends before the video does.
    const quick = tempos(cues, [3, 3, 4.4], 12);
    expect(8 + 4.4 / quick[2]!).toBeLessThanOrEqual(12.001);
  });

  it("goes back to the plain line only when that isn't enough", () => {
    const lines = cues.map((c) => ({ ...c, text: "A longer way to say it.", plain: "Short." }));
    expect(longestRewrite(lines, [4.5, 3, 3], 12)).toBe(-1);
    expect(longestRewrite(lines, [7, 3, 3], 12)).toBe(0);
    expect(longestRewrite(cues, [7, 3, 3], 12)).toBe(-1);
  });

  it("keeps the rewrites that aren't what makes it late", () => {
    const plain = "A plain line that takes long.";
    // The first line, read as written, is the long one: the shorter rewrites after it make up for some of that.
    const lines = [{ at: 0, text: plain }, { at: 4, text: "Shorter.", plain }, { at: 8, text: "Shorter.", plain }];
    expect(longestRewrite(lines, [7, 2, 2], 12)).toBe(-1);
    // Nor does a longer one after the last late line.
    expect(longestRewrite([lines[0]!, { at: 4, text: "Hm." }, { at: 8, text: `${plain} And more.`, plain }], [7, 1, 3], 12)).toBe(-1);
  });
});

describe("measuring", () => {
  it("knows half a line when it gets one", () => {
    const gust = "Strongest gust: 104 miles per hour, near Sault Ste. Marie, Michigan.";
    // 4.3 s as a whole; it broke off after "104".
    expect(tooShort(gust)).toBeGreaterThan(1.9);
    expect(tooShort(gust)).toBeLessThan(4.3);
    expect(tooShort("128,450 acres, 12 percent contained.")).toBeGreaterThan(1.9);
    // The fastest of all the lines in the trials.
    expect(tooShort("Could it reach you?")).toBeLessThan(0.8);
  });

  const tone = (seconds: number, amplitude: number, rate = 1000) => Int16Array.from({ length: seconds * rate }, (_, i) => amplitude * 32767 * Math.sin(i));

  it("tells a line that's heard from silence and from sound that has ended", () => {
    expect(level(tone(4, 0.2), 1, 2, 1000)).toBeCloseTo(-17, 0);
    expect(level(tone(4, 0.001), 1, 2, 1000)).toBeLessThan(QUIET_DB);
    expect(level(new Int16Array(4000), 1, 2, 1000)).toBe(-Infinity);
    expect(level(tone(4, 0.2), 5, 2, 1000)).toBe(-Infinity);
    expect(level(new Int16Array(0), 0, 2, 1000)).toBe(-Infinity);
  });

  it("ends a line with its last word, not with the silence after it", () => {
    const sound = new Int16Array(3000);
    sound.set(tone(2, 0.2));
    expect(said(sound, 1000)).toBeCloseTo(2, 1);
    expect(said(new Int16Array(3000), 1000)).toBe(0);
  });
});

const has = (tool: string) => {
  try {
    execFileSync(tool, ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

// Real files through ffmpeg, with stand-ins for edge-tts and the voice on this computer.
describe.skipIf(!has("ffmpeg") || !has("ffprobe"))("the finished video", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "voice-test-"));
  const video = path.join(dir, "video.mp4");
  const cues = [{ at: 0, text: "Six places got a foot." }, { at: 3, text: "83 got 6 inches or more." }];
  const once = { rounds: [0], tries: [0], limit: 60 };
  const tool = (sound: string) => {
    writeFileSync(path.join(dir, "edge-tts"), `#!/bin/sh\nfor out; do :; done\n${sound}\n`);
    chmodSync(path.join(dir, "edge-tts"), 0o755);
    vi.stubEnv("PATH", `${dir}:${process.env.PATH}`);
  };
  const speak = (filter: string) => tool(`exec ffmpeg -v error -y -f lavfi -i "${filter}" "$out"`);
  const make = () => {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=s=64x64:r=10:d=6", video]);
    return readFileSync(video);
  };
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(video, { force: true });
  });

  it("is only taken when every line can be heard in it", async () => {
    make();
    speak("sine=300:d=2");
    const read = await addVoice(video, cues, "andrew", once);
    expect(read.map((c) => c.at)).toEqual([0, 3]);
    const sound = await soundOf(video);
    for (const c of read) expect(level(sound, c.at, 2)).toBeGreaterThan(QUIET_DB);
    expect(level(sound, 2.2, 0.6)).toBeLessThan(QUIET_DB);
  }, 60_000);

  it("holds its last picture until the last line has been read", async () => {
    make();
    speak("sine=300:d=2.5");
    const read = await addVoice(video, [cues[0]!, { at: 5, text: "Until late tonight." }], "andrew", once);
    // At its fastest 2.2 s, from the 5th of 6 seconds.
    expect(await seconds(video)).toBeGreaterThan(7.2);
    expect(level(await soundOf(video), read[1]!.at, 2.1)).toBeGreaterThan(QUIET_DB);
    const picture = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=duration", "-of", "csv=p=0", video], { encoding: "utf8" });
    expect(Number(picture)).toBeGreaterThan(7.2);
  }, 60_000);

  it("stays as it was, and isn't posted, when a line came back silent or not at all", async () => {
    // Files that aren't the voice's.
    for (const f of ["kokoro-v1.0.onnx", "voices-v1.0.bin"]) copyFileSync(import.meta.filename, path.join(dir, f));
    vi.stubEnv("OFFLINE_VOICE_FILES", `file://${dir}`);
    vi.stubEnv("OFFLINE_VOICE_DIR", path.join(dir, "offline"));
    const before = make();
    // Audio of the right length with nothing in it. By the words, not "83" alone: the random folder in "$*" can have that too.
    tool(`case "$*" in *"83 got"*) in="anullsrc=d=2" ;; *) in="sine=300:d=2" ;; esac\nexec ffmpeg -v error -y -f lavfi -i "$in" -t 2 "$out"`);
    await expect(addVoice(video, cues, "andrew", once)).rejects.toThrow("No voice could read it");
    tool("echo 'edge_tts.exceptions.NoAudioReceived: No audio was received.' >&2; exit 1");
    await expect(addVoice(video, cues, "andrew", once)).rejects.toThrow("No voice could read it");
    // Far softer than a voice ever is; and just loud enough by itself, but not beside the other line.
    const soft = (one: number, other: number) => tool(`case "$*" in *"83 got"*) v=${one} ;; *) v=${other} ;; esac\nexec ffmpeg -v error -y -f lavfi -i "sine=300:d=2,volume=$v" "$out"`);
    soft(0.06, 1);
    await expect(addVoice(video, cues, "andrew", once)).rejects.toThrow("No voice could read it");
    soft(0.35, 5);
    await expect(addVoice(video, cues, "andrew", once)).rejects.toThrow("1 of 2 lines can't be heard in the finished video, the first: 83 got 6 inches or more.");
    expect(readFileSync(video).equals(before)).toBe(true);
  }, 60_000);
});

describe.skipIf(process.platform !== "linux")("the voice on this computer", () => {
  const script = path.resolve(import.meta.dirname, "../scripts/offline-voice.sh");

  it("uses nothing that isn't the file it was tried with", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "offline-test-"));
    for (const f of ["kokoro-v1.0.onnx", "voices-v1.0.bin"]) copyFileSync(import.meta.filename, path.join(dir, f));
    const go = () => execFileSync("bash", [script], { env: { ...process.env, OFFLINE_VOICE_DIR: path.join(dir, "voice"), OFFLINE_VOICE_FILES: `file://${dir}` }, stdio: "pipe" });
    expect(go).toThrow(/checksum/);
    // Nor the next time.
    expect(go).toThrow(/checksum/);
    rmSync(dir, { recursive: true });
  });

  it("has a checksum for every package", () => {
    const packages = readFileSync(script.replace(/\.sh$/, ".txt"), "utf8").split("\n").filter((l) => l && !l.startsWith("#"));
    expect(packages.length).toBeGreaterThan(10);
    for (const p of packages) expect(p).toMatch(/^[a-z-]+==[\d.]+( --hash=sha256:[0-9a-f]{64})+$/);
  });
});
