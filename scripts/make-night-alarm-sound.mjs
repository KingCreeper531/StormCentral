/**
 * Makes the sound of the Android app's alarm for tornado warnings (NightAlarm.java):
 *   node scripts/make-night-alarm-sound.mjs   (needs ffmpeg)
 *
 * Square waves of 520 and 700 Hz in turn. In tests a 520 Hz square wave woke far more people than the high beep of a smoke
 * alarm (Bruck and Thomas 2007, "Waking effectiveness of alarms for adults who are hard of hearing"), and its overtones
 * are where a phone's speaker is loud. Keep it away from the tones of the Emergency Alert System and of weather radio
 * (853, 960 and 1050 Hz), which may only be used for real alerts of theirs, and from three beeps and a pause, which
 * means fire. A phone keeps the sound its channel was made with: another sound needs another CHANNEL in NightAlarm.java.
 */
import { spawnSync } from "node:child_process";

const RATE = 44_100;
const TONE_S = 0.3;
/** One round: four times both tones, and a breath. */
const ROUND = [520, 700, 520, 700, 520, 700, 520, 700, 0, 0];

const samples = new Int16Array(Math.round(RATE * TONE_S) * ROUND.length);
const each = samples.length / ROUND.length;
ROUND.forEach((hz, n) => {
  for (let i = 0; hz && i < each; i++) {
    let v = 0;
    // The odd overtones make it square; none above what the file can hold.
    for (let k = 1; k * hz < 12_000; k += 2) v += Math.sin((2 * Math.PI * k * hz * i) / RATE) / k;
    // Soft edges of 5 ms, or it clicks.
    const edge = Math.min(1, i / (RATE * 0.005), (each - 1 - i) / (RATE * 0.005));
    samples[n * each + i] = Math.round(v * edge * 32_767 * 0.95);
  }
});
const made = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-fflags", "+bitexact", "-c:a", "libvorbis", "-flags:a", "+bitexact", "-q:a", "5", "android/app/src/main/res/raw/night_alarm.ogg"], { input: Buffer.from(samples.buffer), stdio: ["pipe", "inherit", "inherit"] });
process.exit(made.status ?? 1);
