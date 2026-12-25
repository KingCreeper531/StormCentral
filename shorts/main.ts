/**
 * Makes the Storm Central Shorts: one kind per run (SHORTS_KIND), each giving
 * zero or more videos, drawn (render.ts) and uploaded to YouTube (youtube.ts)
 * with a Spanish localization and into the kind's playlist. GitHub Actions
 * runs each kind on its own schedule (.github/workflows/youtube-shorts.yml);
 * see shorts/README.md.
 *
 * Kinds (kinds/*.ts):
 *   outlook   the morning severe weather outlook (every day)
 *   recap     the evening storm report recap (active days only)
 *   weekly    the next eight days of outlooks (Sundays)
 *   tropical  an update for each named storm (while there are any)
 *   fire      the most significant active wildfire (when one is big, growing or far from contained)
 *   lesson    Radar School: a full-length (16:9) lesson on reading radar (Wednesdays)
 *   seasonal  NOAA's three-month temperature and precipitation outlook (the third Thursday of each month)
 *   snow      the past 24 hours of snowfall reports (mornings after a real snow)
 *   review    the weather week in review: a full-length (16:9) video of the week's storm reports, the busiest days on radar and the snow (Sundays)
 *   history   On This Day: a historic storm on its anniversary, on the real radar that saw it (dates in the catalog only)
 *   breaking  a Tornado or Flash Flood Emergency, Extreme Wind Warning, PDS tornado warning or watch, or SPC High Risk
 *             (checked every 10 minutes by .github/workflows/youtube-breaking.yml)
 *
 * Environment:
 *   SHORTS_KIND            which kind to make (default outlook)
 *   YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN  YouTube credentials (missing → render only)
 *   SHORTS_UPLOAD=1        upload the videos (otherwise they're only rendered)
 *   SHORTS_PRIVACY         public (default), unlisted or private
 *   SHORTS_PLAYLISTS=false don't add videos to playlists
 *   SHORTS_WAIT_MIN        outlook: minutes to wait for today's morning outlook (default 50)
 *   SHORTS_LATEST=1        outlook: the latest Day 1 outlook, whatever its time; recap: post even on a quiet day;
 *                          seasonal: the latest outlook, however old; snow: post even without a real snow
 *   SHORTS_SNOW_UNTIL      snow: end the 24 hours at this past time (ISO) instead of now, to make an old storm's (testing)
 *   SHORTS_REVIEW_UNTIL    review: end the week at this past time (ISO) instead of now, to make an old week's (testing)
 *   SHORTS_SKIP_QUIET=true outlook: no video on days under SHORTS_OUTLOOK_MIN_LEVEL (default 2, Slight); weekly: none for a week without a risk
 *                          (on by default in the workflow: no look-alike "nothing today" posts)
 *   SHORTS_VOICE=false     no narrator, and so nothing is uploaded: no video goes up without its voice (otherwise edge-tts
 *                          reads a script timed to the scenes, or a voice on this computer; see voice.ts)
 *   SHORTS_VOICE_NAME      the narrator's voice (default en-US-AndrewNeural; "offline" for the one on this computer)
 *   SHORTS_DAY             the day the video is for, from the workflow (default: worked out from the clock, post.ts)
 *   SHORTS_REPLACE         the YouTube id or link of an older copy, made private once the new video is up
 *   SHORTS_AI=true         livelier narration: a model rewrites the script, every line checked against the facts (script.ts)
 *   ANTHROPIC_API_KEY      the Anthropic API writes it instead of Ollama (ANTHROPIC_MODEL, default claude-haiku-5-5)
 *   SHORTS_AI_MODEL        the Ollama model, without an Anthropic key (default gemma3:12b)
 *   OLLAMA_HOST            where Ollama listens (default 127.0.0.1:11434)
 *   SHORTS_AI_COMPARE=1    also save each video with the plain narration, as <key>-plain.mp4
 *   SHORTS_TROPICAL_MAX    tropical: at most this many storms (default 2, strongest first)
 *   SHORTS_FIRE_MAX        fire: at most this many fires (default 1)
 *   SHORTS_BREAKING_MAX    breaking: at most this many events per run (default 1)
 *   SHORTS_BREAKING_DAILY_MAX  breaking: at most this many a day (default 2; YouTube's quota allows about 6 uploads)
 *   SHORTS_BREAKING_EVENT  breaking: the event key to make first (from breaking-check.ts)
 *   SHORTS_HISTORY_DATE    history: make the video as if today were this date (YYYY-MM-DD; previews)
 *   SHORTS_LESSON          lesson: which lesson (number or id) instead of this week's
 *   SHORTS_STATE_DIR       where yesterday's fire sizes, breaking's posted events and each kind's recent posts
 *                          (variety.ts: no repeats, a rotating look) are kept (default shorts/.state)
 *   SHORTS_OUT_DIR         where the MP4s and their metadata go (default shorts/out)
 *   SHORTS_FIXTURES        a folder of saved source files to use instead of fetching (testing)
 *   SHORTS_SAVE            a folder to save the fetched source files into (to make fixtures)
 */
import { appendFileSync, copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { breakingKind } from "./kinds/breaking";
import { fireKind } from "./kinds/fire";
import { lessonKind } from "./kinds/lesson";
import { outlookKind } from "./kinds/outlook";
import { recapKind } from "./kinds/recap";
import { reviewKind } from "./kinds/review";
import { seasonalKind } from "./kinds/seasonal";
import { snowKind } from "./kinds/snow";
import { historyKind } from "./kinds/history";
import { tropicalKind } from "./kinds/tropical";
import { weeklyKind } from "./kinds/weekly";
import { narration, type Cue } from "./narration";
import { isAnother, outcome, replaces, shortDay, upToday } from "./post";
import { renderShort, renderStill } from "./render";
import { stillNews } from "./retry";
import { livelyNarration } from "./script";
import type { Kind, Video } from "./video";
import { chooseVariety, freshTitle, readMemory, repeatOf, varietyData, writeMemory } from "./variety";
import { addVoice, BREAKING, DEFAULT_VOICE, readyOffline, seconds, USUAL } from "./voice";
import { accessToken, addToPlaylist, credentialsFromEnv, makePrivate, passing, setThumbnail, uploadVideo, videoId, YouTubeError, type VideoMeta } from "./youtube";

const env = process.env;
const KINDS: Record<string, Kind> = { outlook: outlookKind, recap: recapKind, weekly: weeklyKind, tropical: tropicalKind, fire: fireKind, breaking: breakingKind, lesson: lessonKind, seasonal: seasonalKind, snow: snowKind, review: reviewKind, history: historyKind };
const PLAYLIST_ABOUT: Record<string, string> = {
  "Daily Severe Weather Outlook": "Every morning: the day's severe weather outlook from NOAA's Storm Prediction Center, on a map.",
  "Storm Reports": "On active severe weather days: the day's tornado, wind and hail reports from the National Weather Service.",
  "Severe Weather: Week Ahead": "Every Sunday: the severe weather outlook for the next eight days.",
  "Tropical Updates": "Hurricane and tropical storm updates from the National Hurricane Center, while storms are active.",
  "Wildfire Updates": "Updates on significant US wildfires from the National Interagency Fire Center: size, growth and containment.",
  "Week in Review":
    "Every Sunday: the past week in weather, from the National Weather Service's storm reports, with the busiest storm days replayed on radar and the week's snow.",
  "Snow Totals": "After every real snowstorm: the past 24 hours of snowfall reports from the National Weather Service, on a map, with the biggest totals.",
  "Seasonal Outlooks":
    "Every month: NOAA's outlook for the next three months, where a warmer, colder, wetter or drier than normal season is more likely, from the Climate Prediction Center.",
  "Radar School": "A free weekly series on reading weather radar: how it works, the colors, velocity, hook echoes, debris signatures and more, with simulated radar examples.",
  "On This Day in Weather":
    "Historic storms on their anniversaries, on the real radar that saw them: the scans as the storm closed in, what the radar showed, and the facts from the National Weather Service.",
  "Breaking Severe Weather":
    "Tornado and flash flood emergencies, PDS tornado warnings and watches, and High Risk days, as they're issued. Not an official warning source; follow the National Weather Service.",
};

function setOutput(name: string, value: string) {
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

function metaOf(v: Video): VideoMeta {
  return {
    title: v.title,
    description: v.description,
    tags: v.tags,
    privacy: ["public", "unlisted", "private"].includes(env.SHORTS_PRIVACY ?? "") ? env.SHORTS_PRIVACY! : "public",
    localizations: { es: v.es },
  };
}

async function main() {
  const kind = (env.SHORTS_KIND || "outlook").trim().toLowerCase();
  const make = KINDS[kind];
  if (!make) throw new Error(`Unknown SHORTS_KIND "${kind}" (${Object.keys(KINDS).join(", ")})`);
  const outDir = env.SHORTS_OUT_DIR || "shorts/out";
  mkdirSync(outDir, { recursive: true });
  // The one the run started on, like the workflow's markers: a recap that's up a minute after 12Z is still last night's.
  const itsDay = env.SHORTS_DAY || shortDay(kind, Date.now());

  const manual = env.SHORTS_LATEST === "1";
  const creds = credentialsFromEnv();
  const voiced = env.SHORTS_VOICE !== "false";
  const upload = env.SHORTS_UPLOAD === "1" && !!creds && voiced;
  let failed: unknown = null;
  const breaking = kind === "breaking";
  const another = isAnother(kind, env);
  const ran = { uploaded: 0, missed: 0, another, scheduled: upload && !manual };
  // Told as soon as it changes, since the run can still be stopped (the last value counts).
  const tell = () => {
    for (const [name, value] of Object.entries(outcome(ran))) setOutput(name, String(value));
  };
  // A video that isn't up doesn't stop the others (two storms, say). A scheduled one isn't a failed run either when it's
  // made again: by youtube-retry.yml every hour, which fails when it never gets there. Breaking news is made again by the
  // next check, within 10 minutes; nothing would say later that it can't be drawn or uploaded, so those do fail.
  const miss = (what: string, err: unknown, again = ran.scheduled && !breaking) => {
    console.error(`::${again ? "warning" : "error"}::${what}, so it isn't posted${again ? `; it's made again ${breaking ? "with the next check" : "within the hour"}` : ""}: ${err instanceof Error ? err.message : err}`);
    ran.missed++;
    tell();
    if (!again) failed = err;
  };

  // GitHub starts some runs ten hours late. Today's risk isn't news at night: the run would wait an hour for tomorrow's
  // outlook, and then count as a video that never went up, also on a day that had none.
  if (ran.scheduled && (kind === "outlook" || kind === "weekly") && !stillNews(kind, itsDay, Date.now())) {
    return console.log(`Too late for the ${kind} of ${itsDay}: nothing is made.`);
  }

  let made: Video[];
  try {
    made = await make({ env, fixtures: env.SHORTS_FIXTURES || undefined, save: env.SHORTS_SAVE || undefined });
  } catch (err) {
    // A source that doesn't answer. Nobody knows yet whether there is any news today; the next try finds out.
    miss(`Loading what ${kind} is made from failed`, err);
    if (failed) throw failed;
    return;
  }
  // What this kind posted lately: the same news isn't posted again (manual runs make it anyway), and each post
  // looks and reads a little differently from the last (variety.ts).
  const stateDir = env.SHORTS_STATE_DIR || "shorts/.state";
  const memory = readMemory(stateDir, kind);
  const videos = made.filter((v) => {
    const seen = upToday(v, kind, memory, itsDay) ?? repeatOf(v, memory);
    if (!seen) return true;
    console.log(`${v.key}: the same news went up ${Math.round((Date.now() - seen.at) / 3_600_000)} h ago ("${seen.title}")${manual ? "; making it anyway (manual run)" : "; skipping it"}.`);
    return manual;
  });
  const old = replaces(env, videos.length, videoId);
  if (!videos.length) {
    // The other storm went up and this one is gone: nothing left to do today.
    if (upload && made.length && made.every((v) => upToday(v, kind, memory, itsDay))) setOutput("posted", "true");
    // Loaded, and no news: what an earlier try today couldn't find out is known now, so nothing is made again (retry.ts).
    else if (ran.scheduled) setOutput("quiet", "true");
    return console.log(`No ${kind} video this time.`);
  }
  const day = new Date().toISOString().slice(0, 10);
  const chosen = new Map(
    videos.map((v) => {
      const c = chooseVariety(v, memory, day);
      v.data = { ...v.data, variety: varietyData(v, c) };
      v.title = freshTitle(v, c.titleStyle) ?? v.title;
      return [v, c] as const;
    }),
  );

  // Asked for now, so a login that no longer works stops the run before the rendering.
  if (upload) {
    try {
      await accessToken(creds!);
    } catch (err) {
      if (!passing(err)) throw err;
      miss("Google didn't answer the login", err);
      if (failed) throw failed;
      return;
    }
  }

  for (const v of videos) {
    const out = join(outDir, `${v.key}.mp4`);
    const meta = metaOf(v);
    const saveMeta = (said?: Cue[]) =>
      writeFileSync(join(outDir, `${v.key}.json`), JSON.stringify({ ...meta, playlist: v.playlist, ...(said ? { narration: said } : {}) }, null, 2));
    saveMeta();
    console.log(`\n── ${v.key} ──\nTitle: ${v.title}\nTítulo: ${v.es.title}\n\n${v.description}\n`);
    const started = Date.now();
    // Should the voice service be busy, breaking news has the other voice there by the time the pictures are drawn.
    if (breaking && voiced) readyOffline();
    try {
      await renderShort(v.template, v.data, out, { ...v.size, cors: v.cors });
    } catch (err) {
      miss(`Drawing ${v.key} failed`, err);
      continue;
    }
    console.log(`Rendered ${out} in ${Math.round((Date.now() - started) / 1000)} s.`);
    // Full-length videos get their own thumbnail (kept with the video, so a test run shows it too).
    const thumb = v.thumbnailAt != null ? join(outDir, `${v.key}-thumbnail.jpg`) : null;
    if (thumb) await renderStill(v.template, v.data, v.thumbnailAt!, thumb, { ...v.size, cors: v.cors }).catch((err: unknown) => console.warn(`::warning::No thumbnail: ${err instanceof Error ? err.message : err}`));
    let said: Cue[] | null = null;
    if (voiced) {
      const voice = env.SHORTS_VOICE_NAME || DEFAULT_VOICE;
      const plain = narration(v);
      let cues = plain;
      // Breaking news reads the warning's facts as written (no AI rewording of life-threatening warnings),
      // and Radar School its hand-checked lesson script.
      if (env.SHORTS_AI === "true" && plain.length && !breaking && kind !== "lesson") {
        const writer = { anthropicKey: env.ANTHROPIC_API_KEY || undefined, anthropicModel: env.ANTHROPIC_MODEL || undefined, host: env.OLLAMA_HOST, model: env.SHORTS_AI_MODEL || undefined };
        cues = await livelyNarration(v, plain, await seconds(out), writer).catch((err: unknown) => {
          console.warn(`::warning::The AI narrator failed; using the plain script: ${err instanceof Error ? err.message : err}`);
          return plain;
        });
        if (env.SHORTS_AI_COMPARE === "1") {
          const other = join(outDir, `${v.key}-plain.mp4`);
          copyFileSync(out, other);
          await addVoice(other, plain, voice, { ...USUAL, rounds: [0] }).catch((err: unknown) => console.warn(`::warning::No plain narration for ${v.key}: ${err instanceof Error ? err.message : err}`));
        }
      }
      try {
        said = await addVoice(out, cues, voice, breaking ? BREAKING : USUAL);
        console.log("Added the narration.");
        saveMeta(said);
      } catch (err) {
        miss(`No voice for ${v.key}`, err, ran.scheduled);
        continue;
      }
    }
    // Never without its voice.
    if (!upload || !said) continue;

    let token: string;
    let id: string;
    try {
      // A token lasts an hour, and a full-length video can take longer than that to render and read.
      token = await accessToken(creds!);
      id = await uploadVideo(out, meta, token);
    } catch (err) {
      miss(`Uploading ${v.key} failed`, err);
      continue;
    }
    // Recorded at once: whatever goes wrong later in the run, a later one mustn't post it again.
    ran.uploaded++;
    setOutput("uploaded", "true");
    tell();
    const c = chosen.get(v)!;
    memory.posts.push({ at: Date.now(), day: itsDay, key: v.key, title: v.title, subject: v.repeat?.subject, fingerprint: v.repeat?.fingerprint, ...(another ? { another } : {}), ...c });
    writeMemory(stateDir, kind, memory);
    console.log(v.size ? `Uploaded → https://youtu.be/${id}` : `Uploaded → https://youtube.com/shorts/${id}`);
    if (thumb && existsSync(thumb)) {
      await setThumbnail(id, thumb, token).then(
          () => console.log("Set the thumbnail."),
          (err: unknown) =>
            console.warn(
              `::warning::Couldn't set the thumbnail: ${err instanceof Error ? err.message : err}` +
                (err instanceof YouTubeError && err.status === 403 ? " (custom thumbnails need a verified channel: youtube.com/verify)" : ""),
            ),
        );
    }
    // A video made again: the older copy goes private (kept on the channel, out of everyone's sight).
    if (old) {
      await makePrivate(old, token).then(
        () => console.log(`Made the older copy private: ${old}`),
        (err: unknown) => console.warn(`::warning::Couldn't make the older copy (${old}) private: ${err instanceof Error ? err.message : err}`),
      );
    }
    if (env.SHORTS_PLAYLISTS !== "false") {
      await addToPlaylist(id, v.playlist, PLAYLIST_ABOUT[v.playlist] ?? "", token).then(
        () => console.log(`Added to the playlist "${v.playlist}".`),
        (err: unknown) => {
          const scope = err instanceof YouTubeError && err.status === 403;
          console.warn(
            `::warning::Couldn't add the video to "${v.playlist}": ${err instanceof Error ? err.message : err}` +
              (scope ? " (the refresh token needs the https://www.googleapis.com/auth/youtube scope for playlists)" : ""),
          );
        },
      );
    }
  }

  if (!upload) console.log(!creds ? "\nNo YouTube credentials; rendered only." : voiced ? "\nNot uploading (SHORTS_UPLOAD isn't 1)." : "\nNot uploading: no video goes up without its voice (SHORTS_VOICE is false).");
  if (failed) throw failed;
}

export const done = main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
