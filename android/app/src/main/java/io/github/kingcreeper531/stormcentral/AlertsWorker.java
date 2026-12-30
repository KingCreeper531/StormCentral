package io.github.kingcreeper531.stormcentral;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.SystemClock;
import android.webkit.CookieManager;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

/**
 * Storm Central's notifications on Android, done natively.
 *
 * <p>WorkManager runs this about every 15 minutes, whether the app is open,
 * closed or swiped away, and again after a reboot. The page also asks for a
 * run whenever the app comes to the front. Each run reads the settings the
 * page saved (the {@code config} JSON in the shared preferences file, see
 * lib/alerting/types.ts {@code WatchConfig}) and checks, for every watched
 * place:
 *
 * <ul>
 *   <li>NWS warnings (api.weather.gov), and Environment Canada's where the NWS doesn't warn (the Storm Central
 *       server's /api/canada-alerts), each announced once ({@link WarningRules});</li>
 *   <li>lightning nearby (NOAA nowCOAST strike density, last 15 minutes);</li>
 *   <li>severe spotter reports nearby (the Storm Central server, when there is one);</li>
 *   <li>the morning briefing, once a day at the chosen time;</li>
 *   <li>rain or snow about to start at your location (Open-Meteo 15-minute forecast);</li>
 *   <li>strong radar storms heading for a place (the Storm Central server's /api/storm-eta);</li>
 *   <li>confirmations and comments on your own reports (/api/activity, with the app's sign-in cookie).</li>
 * </ul>
 *
 * Custom forecast alerts stay with the JavaScript engine (the page and the
 * background runner).
 */
public final class AlertsWorker extends Worker {

    static final String PREFS = WeatherWidgetData.PREFS;
    static final String CURRENT_PLACE = "current";

    static final String UA = "StormCentral/0.4 (github.com/KingCreeper531/StormCentral)";
    private static final int TIMEOUT_MS = 15_000;
    private static final int MAX_BYTES = 2 * 1024 * 1024;
    private static final long HOUR = 3_600_000L;

    private static final String SEEN_ALERTS = "native-seen-alerts";
    /** How dangerous each of those was ({@link WarningRules#dangerLevel}), to tell an update that escalates it. */
    private static final String SEEN_ALERT_LEVELS = "native-seen-alert-levels";
    /** The spots their notifications go by ({@link WarningRules#spotTold}). */
    private static final String SEEN_ALERT_SPOTS = "native-seen-alert-spots";
    /** Since when they are missing from the list ({@link WarningRules#goneForGood}). */
    private static final String SEEN_ALERT_MISSING = "native-seen-alert-missing";
    /** Until when the last message about them stays on the list ({@link WarningRules#noteRuns}). */
    private static final String SEEN_ALERT_RUNS = "native-seen-alert-runs";
    /** Which were taken down because a list lacked them ({@link WarningRules#wasTakenDown}). */
    private static final String SEEN_ALERT_DOWN = "native-seen-alert-down";
    /** Which of their notifications are on the phone ({@link Shown}). */
    private static final String SHOWN_ALERTS = "native-shown-alerts";
    /** Which floods and storm surges made a sound ({@link Floods}, {@link Surges}, {@link Dams}). */
    private static final String SEEN_ALERT_RANG = "native-seen-alert-rang";
    /** One check at a time: the app asks for one when it opens while the periodic one may be running. */
    private static final Object RUN_LOCK = new Object();
    /** One at a time tells about warnings. Held while showing and noting them, never during a download. */
    private static final Object SEEN_LOCK = new Object();
    /** The spots the NWS last said it doesn't warn for, with when that was: what fails there needn't keep Canada's from being asked for. */
    private static final String NOT_US = "native-not-nws";
    /** When a place's list was last known whole, by its spot (ServerList.isOld). */
    private static final String LISTED_AT = "native-listed-at";
    private static final String SEEN_REPORTS = "native-seen-reports";
    private static final String LIGHTNING_AT = "native-lightning-at";
    private static final String BRIEFING_DAY = "native-briefing-day";
    private static final String RAIN_AT = "native-rain-at";
    private static final String STORMS_SEEN = "native-storms-seen";
    private static final String ACTIVITY_SINCE = "native-activity-since";
    /** The checks this build runs, reported to the page (StormAlertsPlugin.status) so it skips them. */
    static final String[] FEATURES = {"warnings", "lightning", "spotter", "briefing", "rain", "storms", "activity", "canada"};
    static final String LAST_RUN = "native-last-run";
    /** A {@link CheckResult}. */
    static final String LAST_CHECK = "native-last-check";
    /** The same as an English sentence, from a version before that. */
    static final String LAST_RESULT = "native-last-result";

    private static final String LIGHTNING_WMS = "https://nowcoast.noaa.gov/geoserver/observations/lightning_detection/ows";
    /** One notification per place while lightning keeps going, at most this often. */
    private static final long LIGHTNING_COOLDOWN_MS = 45 * 60_000L;
    /** Spotter reports older than this aren't news any more. */
    private static final long REPORT_MAX_AGE_MS = 60 * 60_000L;
    /** A briefing missed by more than this (phone off, no network) is skipped for the day. */
    private static final long BRIEFING_WINDOW_MS = 3 * HOUR;
    /** One rain-soon notification per spell (lib/alerting/extras.ts RAIN_COOLDOWN_MS). */
    private static final long RAIN_COOLDOWN_MS = 90 * 60_000L;
    /** Below this many mm in 15 minutes it's dry (lib/weather/rain-outlook.ts WET_MM). */
    private static final double WET_MM = 0.1;

    public AlertsWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        Notifier.ensureChannels(ctx);
        CheckResult result;
        boolean[] missed = {false};
        try {
            synchronized (RUN_LOCK) {
                result = runChecks(ctx, System.currentTimeMillis(), missed);
            }
        } catch (Exception e) {
            result = CheckResult.failed(e);
        }
        // Keep the widgets' forecast fresh without the app being opened, and show any new
        // warning the background runner wrote into the snapshot.
        try {
            WeatherWidgetProvider.refreshNow(ctx);
        } catch (Exception ignored) {
            // No widgets, or none placed.
        }
        // Stored as text: the background runner shares this file and reads only strings.
        prefs(ctx).edit().putString(LAST_RUN, String.valueOf(System.currentTimeMillis())).putString(LAST_CHECK, result.toString()).remove(LAST_RESULT).apply();
        if (!result.isError()) PushTrial.checked(ctx, System.currentTimeMillis());
        PushRegistration.tend(ctx);
        if (NightAlarm.asks(ctx)) {
            NightAlarm.again(ctx);
            AlertsScheduler.whileRinging(ctx, getTags().contains(AlertsScheduler.RINGING));
        }
        // The on-time briefing run plans tomorrow's.
        if (getTags().contains(AlertsScheduler.BRIEFING_TAG)) AlertsScheduler.scheduleBriefing(ctx, false);
        // Again in half a minute, a minute and two when warnings couldn't be asked for. Then the next turn is soon enough,
        // while more tries, each after twice the wait, would come later than that.
        return missed[0] && getRunAttemptCount() < 3 ? Result.retry() : Result.success();
    }

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** When the last check finished (epoch ms), or 0. */
    static long lastRun(Context ctx) {
        try {
            return Long.parseLong(prefs(ctx).getString(LAST_RUN, "0"));
        } catch (Exception e) {
            return 0;
        }
    }

    // ---- Configuration ------------------------------------------------------

    static final class Place {
        final String id;
        final String name;
        final double lat;
        final double lon;
        /** Nobody chose it: the example's, for whoever has had its warnings all along (src/lib/alerting/named-place.ts). */
        final boolean example;
        /** Two letters, or "" where the search didn't say it (src/lib/same-spot.ts). */
        final String country;

        Place(String id, String name, double lat, double lon, boolean example, String country) {
            this.id = id;
            this.name = name;
            this.lat = lat;
            this.lon = lon;
            this.example = example;
            this.country = country;
        }
    }

    static JSONObject readConfig(Context ctx) {
        String raw = prefs(ctx).getString("config", null);
        if (raw == null) return null;
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return null;
        }
    }

    private static List<Place> places(JSONObject cfg) {
        List<Place> out = new ArrayList<>();
        JSONArray arr = cfg.optJSONArray("places");
        if (arr == null) return out;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject p = arr.optJSONObject(i);
            // One that's only there for a custom alert isn't warned for (rulesOnly in src/lib/alerting/types.ts).
            if (p == null || !p.has("lat") || !p.has("lon") || p.optBoolean("rulesOnly")) continue;
            out.add(new Place(p.optString("id", "p" + i), p.optString("name", "Your location"), p.optDouble("lat"), p.optDouble("lon"), p.optBoolean("example"), p.optString("country", "")));
        }
        return out;
    }

    /**
     * Places to check: the selected location when asked, and the saved ones. Selected and saved can be the same
     * spot; the saved one stands for both then (watchedPlaces in lib/alerting/watch.ts).
     */
    private static List<Place> watched(List<Place> all, boolean watchCurrent) {
        List<Place> out = new ArrayList<>();
        for (Place p : all) {
            if (CURRENT_PLACE.equals(p.id) && (!watchCurrent || sameSpot(all, p) != null)) continue;
            out.add(p);
        }
        return out;
    }

    /** The places the settings ask to be warned about. */
    static List<Place> watched(JSONObject cfg) {
        JSONObject settings = cfg.optJSONObject("settings");
        return watched(places(cfg), settings == null || settings.optBoolean("watchCurrent", true));
    }

    /** Where a place is, for a notification's id: the same news for the same spot replaces what's showing. */
    private static String spot(Place p) {
        return String.format(Locale.US, "%.3f,%.3f", p.lat, p.lon);
    }

    /** The other of a selected and a saved place that are the same spot, or null. */
    private static Place sameSpot(List<Place> all, Place p) {
        for (Place q : all) {
            if (CURRENT_PLACE.equals(p.id) == CURRENT_PLACE.equals(q.id)) continue;
            if (WarningRules.isSameSpot(p.lat, p.lon, p.country, q.lat, q.lon, q.country)) return q;
        }
        return null;
    }

    /** The place the briefing and rain are for: the selected location while it's watched, else the first saved one. */
    private static Place homePlace(List<Place> all, boolean watchCurrent) {
        for (Place p : all) if (watchCurrent && CURRENT_PLACE.equals(p.id)) return p;
        for (Place p : all) if (!CURRENT_PLACE.equals(p.id)) return p;
        return null;
    }

    // ---- The run ------------------------------------------------------------

    /** Runs every enabled check; returns what the settings screen says of it. {@code missed}: whether a place's warnings couldn't be asked for. */
    static CheckResult runChecks(Context ctx, long now, boolean[] missed) {
        JSONObject cfg = readConfig(ctx);
        if (cfg == null) return CheckResult.not(CheckResult.UNSAVED);
        JSONObject settings = cfg.optJSONObject("settings");
        if (settings == null || !settings.optBoolean("enabled", false)) return CheckResult.not(CheckResult.OFF);
        if (!Notifier.allowed(ctx)) return CheckResult.not(CheckResult.BLOCKED);

        List<Place> all = places(cfg);
        boolean watchCurrent = settings.optBoolean("watchCurrent", true);
        List<Place> warningPlaces = watched(all, watchCurrent);
        Place home = homePlace(all, watchCurrent);

        int sent = 0;
        int warnings = 0;
        int known = 0;
        boolean homeWarned = false;
        // How far the phone's clock is ahead of the NWS's, below zero.
        int ahead = 0;
        CheckResult result = CheckResult.of(warningPlaces.size());
        try {
            takeOver(ctx, cfg, now);
        } catch (Exception e) {
            // Then a place is told twice.
        }
        for (Place p : warningPlaces) {
            boolean isHome = p == home || (home != null && p == sameSpot(all, home));
            try {
                int[] r = checkWarnings(ctx, cfg, settings, p, now);
                warnings += r[0];
                sent += r[1];
                ahead = Math.min(ahead, r[4]);
                // The weather service is asked again soon, as when nobody knew anything.
                if (r[6] > 0) missed[0] = true;
                // With a message that can't be read there's no "no warnings", nor a dry day.
                if (r[3] > 0) result.problem(CheckResult.WARNINGS, p.name);
                else known++;
                if (isHome) homeWarned = r[2] + r[3] + r[5] > 0;
            } catch (NotCovered e) {
                // Asking again won't help, and its silence is no "no warnings".
                result.problem(CheckResult.NOT_COVERED, p.name);
            } catch (Exception e) {
                // Not known isn't "none": the briefing promises no dry day.
                if (isHome) homeWarned = true;
                missed[0] = true;
                result.problem(CheckResult.WARNINGS, p.name);
            }
        }
        try {
            tidy(ctx, cfg, now + ahead);
        } catch (Exception e) {
            // The next check does it.
        }

        JSONObject lightning = settings.optJSONObject("lightning");
        if (lightning != null && lightning.optBoolean("enabled", false)) {
            double km = clamp(lightning.optDouble("radiusKm", 16), 3, 50);
            for (Place p : warningPlaces) {
                try {
                    if (checkLightning(ctx, cfg, p, km, now)) sent++;
                } catch (Exception e) {
                    result.problem(CheckResult.LIGHTNING);
                    break;
                }
            }
        }

        JSONObject spotter = settings.optJSONObject("spotter");
        JSONObject community = cfg.optJSONObject("community");
        if (spotter != null && spotter.optBoolean("enabled", false) && community != null && !community.optString("url", "").isEmpty()) {
            double km = clamp(spotter.optDouble("radiusKm", 40), 5, 200);
            try {
                sent += checkSpotter(ctx, cfg, community, warningPlaces, km, now);
            } catch (Exception e) {
                result.problem(CheckResult.SPOTTER);
            }
        }

        JSONObject briefing = settings.optJSONObject("briefing");
        if (briefing != null && briefing.optBoolean("enabled", false)) {
            try {
                if (checkBriefing(ctx, cfg, briefing, home, homeWarned, now)) sent++;
            } catch (Exception e) {
                result.problem(CheckResult.BRIEFING);
            }
        }

        JSONObject rain = settings.optJSONObject("rain");
        if (rain != null && rain.optBoolean("enabled", false)) {
            try {
                if (checkRain(ctx, cfg, rain, home, now)) sent++;
            } catch (Exception e) {
                result.problem(CheckResult.RAIN);
            }
        }

        String server = serverBase(cfg);
        JSONObject storms = settings.optJSONObject("storms");
        if (storms != null && storms.optBoolean("enabled", false) && server != null) {
            try {
                sent += checkStorms(ctx, cfg, server, warningPlaces, now);
            } catch (Exception e) {
                result.problem(CheckResult.STORMS);
            }
        }

        JSONObject activity = settings.optJSONObject("activity");
        if (activity != null && activity.optBoolean("enabled", false) && community != null && !str(community, "username").isEmpty()) {
            String base = cleanBase(community.optString("url", ""));
            try {
                if (base != null) sent += checkActivity(ctx, cfg, base, now);
            } catch (Exception e) {
                result.problem(CheckResult.ACTIVITY);
            }
        }

        return result.counted(known, warnings, sent);
    }

    // ---- Warnings -----------------------------------------------------------

    /** The NWS doesn't warn for the place. */
    private static final class NotCovered extends IOException {}

    /** So long the NWS's word counts that it doesn't warn for a spot, while it isn't answering. */
    private static final long NOT_US_MS = 7 * 24 * HOUR;
    private static final long ASK_ALONE_MS = 24 * HOUR;

    /**
     * What Environment Canada has out at a place, in the form of the NWS's answer. By our server, which loads Canada's whole
     * list once for everybody (src/lib/feeds/canada-alerts.ts); it says 400 where Canada doesn't warn either.
     */
    private static JSONObject askCanada(JSONObject cfg, JSONObject settings, Place p, long[] answered) throws IOException, JSONException {
        String server = serverBase(cfg);
        if (server == null) throw new NotCovered();
        try {
            String lang = "fr".equals(settings.optString("canadaLang", "")) ? "fr" : "en";
            return CanadaText.asNws(new JSONObject(new String(getBytes(server + "/api/canada-alerts?lat=" + fmt(p.lat) + "&lon=" + fmt(p.lon) + "&lang=" + lang, "application/json", null, answered), "UTF-8")));
        } catch (IOException e) {
            if ("HTTP 400".equals(e.getMessage())) throw new NotCovered();
            throw e;
        }
    }

    /** The place's warnings by our server, in the form of the weather service's ({@link ServerList}); null when it doesn't know either. */
    private static JSONObject askOurs(JSONObject cfg, Place p, long[] answered) {
        String server = serverBase(cfg);
        if (server == null) return null;
        try {
            return ServerList.asNws(new JSONObject(new String(getBytes(server + "/api/alerts?lat=" + fmt(p.lat) + "&lon=" + fmt(p.lon), "application/json", null, answered), "UTF-8")));
        } catch (IOException | JSONException e) {
            return null;
        }
    }

    /** Returns {active matching warnings, notifications sent, those under which the briefing promises no dry day, messages that can't be read, how far the phone's clock is ahead of the NWS's: below zero, or 0, 1 when Canada's list may lack some, 1 when the weather service didn't answer and our server knows only a part}. */
    static int[] checkWarnings(Context ctx, JSONObject cfg, JSONObject settings, Place p, long now) throws Exception {
        // Not cancellations: they carry the warning's event but end it.
        String url = "https://api.weather.gov/alerts/active?status=actual&message_type=alert,update&point=" + fmt(p.lat) + "," + fmt(p.lon);
        long[] answered = {0};
        byte[] bytes = null;
        IOException silent = null;
        JSONObject notUs = readJson(ctx, NOT_US);
        try {
            bytes = getBytes(url, "application/geo+json", null, answered);
            if (notUs.remove(spot(p)) != null) writeJson(ctx, NOT_US, notUs);
        } catch (IOException e) {
            // Its answer for a place outside the area it warns for, and what it would say if it no longer knew a word of
            // the question: so once a day it is asked again with the point alone (askPoint in src/lib/feeds/alerts.ts).
            boolean refused = "HTTP 400".equals(e.getMessage());
            long since = now - notUs.optLong(spot(p), 0);
            if (refused && (since < 0 || since > ASK_ALONE_MS)) {
                try {
                    bytes = getBytes("https://api.weather.gov/alerts/active?point=" + fmt(p.lat) + "," + fmt(p.lon), "application/geo+json", null, answered);
                } catch (IOException again) {
                    if ("HTTP 400".equals(again.getMessage())) writeJson(ctx, NOT_US, notUs.put(spot(p), now));
                    else if (since > NOT_US_MS) silent = again;
                }
            } else if (!refused && since > NOT_US_MS) silent = e;
        }
        JSONObject answer = null;
        if (bytes != null) {
            try {
                answer = new JSONObject(new String(bytes, "UTF-8"));
            } catch (JSONException e) {
                // A page that says it's out of order.
            }
            // Without a list it says nothing about warnings, and none is over because of it.
            if (answer == null || answer.optJSONArray("features") == null) silent = new IOException("no list of alerts");
        }
        // The weather service doesn't answer: our server may still know of some (ServerList). If not, it's as it was.
        boolean ours = silent != null;
        if (ours && (answer = askOurs(cfg, p, answered)) == null) throw silent;
        try {
            if (answer == null) answer = askCanada(cfg, settings, p, answered);
        } catch (NotCovered e) {
            // Nobody warns there: the NWS's word for it isn't kept, or one wrong moment would silence a place in the U.S.
            if (notUs.remove(spot(p)) != null) writeJson(ctx, NOT_US, notUs);
            throw e;
        }
        JSONArray features = answer.optJSONArray("features");
        // Without a list it says nothing about warnings, and none is over because of it.
        if (features == null) throw new IOException("no list of alerts");
        // With the phone's clock an hour ahead, a warning that has just begun would be over: then by the clock of the NWS.
        // Never the other way, or a wrong time from there would end warnings that are in effect (clockOff in alerts.ts).
        long off = answered[0] > 0 ? answered[0] - now : 0;
        now += Math.min(0, off);
        List<JSONObject> all = new ArrayList<>();
        List<JSONObject> alerts = new ArrayList<>();
        int leading = 0;
        int unread = 0;
        JSONObject listedAt = readJson(ctx, LISTED_AT);
        String zone = PlaceClock.zoneAt(p.lat, p.lon);
        long offset = (zone == null ? TimeZone.getDefault() : TimeZone.getTimeZone(zone)).getOffset(now);
        for (int i = 0; i < features.length(); i++) {
            if (AlertReader.notActual(features.opt(i))) continue;
            JSONObject props = null;
            try {
                props = AlertReader.read(features.opt(i));
            } catch (JSONException | RuntimeException e) {
                // One that can't be read takes no other with it.
            }
            if (props == null) {
                unread++;
                continue;
            }
            if (ours && ServerList.isOld(answer, props, listedAt.optLong(spot(p), 0), now)) continue;
            // The NWS lists it for this very place: without an outline that's all there is to go by at night.
            if (!props.has(NightRules.AREA)) NightRules.placeAt(props, p.lat, p.lon);
            all.add(props);
            if (WarningRules.inEffect(props, now) && WarningRules.noDry(props, now, offset)) leading++;
            if (WarningRules.inEffect(props, now) && WarningRules.wanted(props, settings)) alerts.add(props);
        }
        // One of our server's that may lack some is like a message of its own: it tells, and nothing is over or changed by it.
        if (ours && !answer.has("updated")) {
            int sent = announce(ctx, cfg, p, alerts, null, now, IsoTime.parse(str(answer, "changed")));
            return new int[] {alerts.size(), sent, leading, Math.max(1, unread), (int) Math.max(Math.min(0, off), Integer.MIN_VALUE), 0, 1};
        }
        boolean canada = bytes == null && !ours;
        if (!canada && unread == 0) {
            // A phone on its way would gather spots without end.
            WarningRules.forgetDown(listedAt, now);
            writeJson(ctx, LISTED_AT, listedAt.put(spot(p), now));
        }
        // With one that can't be read, nothing is taken down for being missing: that one may be about it.
        long changed = unread > 0 ? IsoTime.NONE : IsoTime.parse(str(answer, "updated"));
        int sent = announce(ctx, cfg, p, alerts, all, now, changed);
        update(ctx, cfg, p, all, canada, now, changed, off);
        if (canada && CanadaText.saysNothing(answer)) throw new IOException("Canada's list may lack some");
        return new int[] {alerts.size(), sent, leading, unread, (int) Math.max(Math.min(0, off), Integer.MIN_VALUE), canada && !answer.has("updated") ? 1 : 0, 0};
    }

    /**
     * Tells about those of a place's warnings that are news ({@link WarningRules}); returns how many it showed.
     * Each is shown first and noted then, so one Android refused, or a phone switched off in between, is told about by
     * the next check. In that second case the same notification comes again, in place of the first. {@code all}: everything
     * the NWS lists for the place, or null when that isn't known, because our server told of the warning. {@code listAt}: when
     * that list last changed, by the NWS's clock.
     */
    static int announce(Context ctx, JSONObject cfg, Place p, List<JSONObject> alerts, List<JSONObject> all, long now, long listAt) throws JSONException {
        synchronized (SEEN_LOCK) {
            JSONObject told = readJson(ctx, SEEN_ALERTS);
            JSONObject levels = readJson(ctx, SEEN_ALERT_LEVELS);
            JSONObject spots = readJson(ctx, SEEN_ALERT_SPOTS);
            int sent = 0;
            Map<String, double[]> watched = watchedAt(cfg);
            JSONObject rang = readJson(ctx, SEEN_ALERT_RANG);
            JSONObject shownBy = readShown(ctx, told, spots);
            String run = Notifier.run(ctx);
            List<WarningRules.News> news = WarningRules.gravestFirst(WarningRules.newsFor(told, levels, rang, alerts, p.id, now), now);
            JSONObject down = readJson(ctx, SEEN_ALERT_DOWN);
            news.removeIf(n -> WarningRules.wasTakenDown(down, n.event, spot(p), listAt));
            // The town on the screen comes last, so what the others were told a moment ago counts too.
            for (Iterator<WarningRules.News> it = news.iterator(); it.hasNext(); ) {
                WarningRules.News n = it.next();
                if (!WarningRules.heardAlready(told, levels, n, watched.keySet(), now)) continue;
                it.remove();
                // Without a spot: saved now, the town is told for itself (takeOver goes by the spot).
                WarningRules.remember(told, levels, n);
            }
            // The alarm first: of two sounds within a second Android plays only one.
            NightAlarm.tell(ctx, cfg, p.id, news, alerts, all, told, now);
            Floods.seen(rang, told, all == null ? alerts : all, all != null, p.id, now);
            for (WarningRules.News n : news) {
                boolean quiet = Floods.isQuiet(rang, told, n, now) || Said.isMilder(n.props, told, p.id);
                String spot = WarningRules.spotFor(spots, n.event, p.id, spot(p), watched);
                if (!Notifier.warning(ctx, warningId(n.event, spot, n.level), warningTitle(cfg, n.props, p), warningBody(ctx, cfg, n.props, p, all == null ? alerts : all, now), warningPage(cfg, n.props, p), quiet, WarningRules.gravity(n.props, now))) continue;
                sent++;
                WarningRules.remember(told, levels, n);
                if (!quiet) {
                    Floods.rang(rang, n, now);
                    Surges.rang(rang, n, now);
                    Dams.rang(rang, n, now);
                }
                spots.put(n.event + "@" + p.id, spot);
                Shown.note(shownBy, n.event + "@" + spot, true, run);
                writeJson(ctx, SHOWN_ALERTS, shownBy);
                writeTold(ctx, told, levels, spots);
                writeJson(ctx, SEEN_ALERT_RANG, rang);
                if (all == null) {
                    JSONObject missing = readJson(ctx, SEEN_ALERT_MISSING);
                    WarningRules.pushed(missing, n, now);
                    writeJson(ctx, SEEN_ALERT_MISSING, missing);
                }
            }
            WarningRules.forgetOthers(rang, told);
            writeJson(ctx, SEEN_ALERT_RANG, rang);
            writeTold(ctx, told, levels, spots);
            showOnWidgets(ctx, cfg, p, alerts, all, now, listAt);
            return sent;
        }
    }

    /**
     * The place's notifications that are still showing say what the warning's newest message does from now on, without a
     * sound, or go away once it's over or has left the place. A worse one took the place of the one before. Then forgets
     * what ended two days ago.
     *
     * {@code all}: everything the NWS lists for the place, or Environment Canada ({@code canada}): neither takes down what the other warned of. {@code listAt}: when that list last changed, by the NWS's clock; {@code off}: that clock less the phone's.
     * One of the NWS's servers can be behind the others: only a list that's newer than a notification takes it down or changes what it says.
     */
    private static void update(Context ctx, JSONObject cfg, Place p, List<JSONObject> all, boolean canada, long now, long listAt, long off) throws JSONException {
        long changed = listAt == IsoTime.NONE ? listAt : listAt - off;
        synchronized (SEEN_LOCK) {
            JSONObject told = readJson(ctx, SEEN_ALERTS);
            JSONObject levels = readJson(ctx, SEEN_ALERT_LEVELS);
            JSONObject spots = readJson(ctx, SEEN_ALERT_SPOTS);
            JSONObject missing = readJson(ctx, SEEN_ALERT_MISSING);
            Map<Integer, Notifier.Showing> showing = Notifier.showing(ctx, Notifier.WARNINGS);
            Map<String, double[]> watched = watchedAt(cfg);
            // The alarm goes by the time since the phone started, which a corrected clock doesn't change. The server's has whole seconds.
            NightAlarm.checked(ctx, cfg, p.id, all, told, now, changed == IsoTime.NONE ? changed : changed - 1_000 - System.currentTimeMillis() + SystemClock.elapsedRealtime());
            JSONObject runs = readJson(ctx, SEEN_ALERT_RUNS);
            JSONObject takenDown = readJson(ctx, SEEN_ALERT_DOWN);
            JSONObject shownBy = readShown(ctx, told, spots);
            String run = Notifier.run(ctx);
            WarningRules.noteRuns(runs, told, all, p.id, now);
            List<WarningRules.News> since = WarningRules.sinceTold(told, levels, all, p.id, now, runs, now + Math.max(0, off));
            for (WarningRules.News n : since) {
                String spot = WarningRules.spotTold(spots, n.event, p.id, spot(p));
                // The place has moved out of it: back in, nothing would be said again, so it stays until its end. Nor does that
                // count as missing: back at the first spot, it would go by the first list, between two messages too. What was
                // counted there isn't forgotten, though, or somebody who comes and goes would keep a cancelled one.
                boolean out = n.gone && (!WarningRules.isAt(spot, p.lat, p.lon) || n.event.startsWith("eccc:") != canada);
                if (!n.gone) WarningRules.stillListed(missing, n.event, p.id, listAt);
                if (out || (n.gone && !WarningRules.goneForGood(missing, n.event, p.id, listAt))) continue;
                // Cancelled. One past its end leaves the widget by itself.
                if (n.props == null && n.ends > now) clearFromWidgets(ctx, p, n.event);
                if (WarningRules.isAnothers(spots, n.event, p.id, watched)) continue;
                if (n.props != null) {
                    int id = warningId(n.event, spot, n.level);
                    boolean there = showing.containsKey(id);
                    // Without a sound: it was told.
                    if (Shown.takenByAndroid(shownBy, n.event + "@" + spot, there, run) && WarningRules.wanted(n.props, cfg.optJSONObject("settings"))) {
                        there = Notifier.warning(ctx, id, warningTitle(cfg, n.props, p), warningBody(ctx, cfg, n.props, p, all, now), warningPage(cfg, n.props, p), true, WarningRules.gravity(n.props, now));
                    }
                    Shown.note(shownBy, n.event + "@" + spot, there, run);
                }
                boolean down = true;
                for (double level : WarningRules.LEVELS) {
                    int id = warningId(n.event, spot, level);
                    Notifier.Showing shown = showing.get(id);
                    if (level > n.level || shown == null) continue;
                    if (level < n.level || (n.props == null && shown.since < changed)) {
                        Notifier.takeDown(ctx, id);
                    } else if (n.props != null && (changed == IsoTime.NONE || shown.since < changed)) {
                        String body = warningBody(ctx, cfg, n.props, p, all, now);
                        String title = warningTitle(cfg, n.props, p);
                        if (!title.equals(shown.title) || !body.equals(shown.body)) Notifier.warning(ctx, id, title, body, warningPage(cfg, n.props, p), true, WarningRules.gravity(n.props, now));
                    } else {
                        down = false;
                    }
                }
                if (n.gone && down) takenDown.put(n.event + "@" + spot(p), missing.optLong(n.event + "@" + p.id));
                // Should it cover the place again, that's news.
                if (n.props == null && down) WarningRules.untell(told, levels, spots, n, spot, p.id, watched, now);
            }
            WarningRules.forget(told, levels, now);
            WarningRules.forgetOthers(spots, told);
            WarningRules.forgetOthers(missing, told);
            WarningRules.forgetOthers(runs, told);
            WarningRules.forgetDown(takenDown, now);
            writeJson(ctx, SEEN_ALERT_MISSING, missing);
            writeJson(ctx, SEEN_ALERT_RUNS, runs);
            writeJson(ctx, SEEN_ALERT_DOWN, takenDown);
            Shown.forgetOthers(shownBy, spots);
            writeJson(ctx, SHOWN_ALERTS, shownBy);
            writeTold(ctx, told, levels, spots);
        }
    }

    /**
     * Before any place is told or anything taken down: a notification may be a newly saved place's by now. For all at once,
     * and only here: telling the first brings its note up to date, and with that it would be the next one's too.
     */
    static void takeOver(Context ctx, JSONObject cfg, long now) throws JSONException {
        synchronized (SEEN_LOCK) {
            JSONObject told = readJson(ctx, SEEN_ALERTS);
            JSONObject levels = readJson(ctx, SEEN_ALERT_LEVELS);
            JSONObject spots = readJson(ctx, SEEN_ALERT_SPOTS);
            WarningRules.takeOver(told, levels, spots, watchedAt(cfg), now);
            writeTold(ctx, told, levels, spots);
        }
    }

    /**
     * Once every place has been asked about, and with none too: takes down what nobody looks after any more. Such a place
     * hasn't been told then.
     */
    private static void tidy(Context ctx, JSONObject cfg, long now) throws JSONException {
        synchronized (SEEN_LOCK) {
            JSONObject told = readJson(ctx, SEEN_ALERTS);
            JSONObject levels = readJson(ctx, SEEN_ALERT_LEVELS);
            JSONObject spots = readJson(ctx, SEEN_ALERT_SPOTS);
            Map<Integer, Notifier.Showing> showing = Notifier.showing(ctx, Notifier.WARNINGS);
            Map<String, double[]> watched = watchedAt(cfg);
            for (String key : WarningRules.leftBehind(told, spots, watched, now)) {
                int at = key.lastIndexOf('@');
                String event = key.substring(0, at);
                String spot = spots.optString(key);
                // Forgotten already, with another note of the same notification.
                if (spot.isEmpty()) continue;
                for (double level : WarningRules.LEVELS) {
                    int id = warningId(event, spot, level);
                    if (showing.containsKey(id)) Notifier.takeDown(ctx, id);
                }
                WarningRules.untell(told, levels, spots, event, spot, key.substring(at + 1));
            }
            // Told again, it would be missing from before.
            JSONObject missing = readJson(ctx, SEEN_ALERT_MISSING);
            WarningRules.forgetOthers(missing, told);
            writeJson(ctx, SEEN_ALERT_MISSING, missing);
            writeTold(ctx, told, levels, spots);
        }
    }

    /** Where the places are that are told about, by id. */
    private static Map<String, double[]> watchedAt(JSONObject cfg) {
        Map<String, double[]> at = new HashMap<>();
        for (Place p : watched(cfg)) at.put(p.id, new double[] {p.lat, p.lon});
        return at;
    }

    /** The widgets say it with the notification, not when the background runner has its next turn. */
    private static void showOnWidgets(Context ctx, JSONObject cfg, Place p, List<JSONObject> alerts, List<JSONObject> all, long now, long listAt) {
        try {
            long own = System.currentTimeMillis();
            JSONObject alert = WidgetWarning.of(all == null ? alerts : all, Lang.spanish(cfg), p.lat, p.lon, now, own);
            if (alert == null) return;
            // By the phone's clock, as the runner compares it.
            alert.put("at", listAt == IsoTime.NONE ? own : Math.min(own, own - now + listAt));
            JSONObject snapshot = WeatherWidgetData.storeWarning(ctx, p.lat, p.lon, alert, all == null || listAt == IsoTime.NONE);
            if (snapshot != null) WeatherWidgetProvider.renderAll(ctx, snapshot);
        } catch (JSONException | RuntimeException e) {
            // Then the runner does it.
        }
    }

    /** With its notification a cancelled warning leaves the widgets too. */
    private static void clearFromWidgets(Context ctx, Place p, String event) {
        try {
            JSONObject snapshot = WeatherWidgetData.clearWarning(ctx, p.lat, p.lon, event);
            if (snapshot != null) WeatherWidgetProvider.renderAll(ctx, snapshot);
        } catch (JSONException | RuntimeException e) {
            // Then the runner does it.
        }
    }

    /** One per warning, place and danger: a warning that got worse is a new notification. */
    private static int warningId(String event, String spot, double level) {
        return id("warn:" + event + "@" + spot + ":" + level);
    }

    private static String warningTitle(JSONObject cfg, JSONObject props, Place p) {
        if (CanadaText.is(props)) return CanadaText.title(props, p.name);
        String event = Lang.event(Lang.spanish(cfg), WarningText.event(props));
        return p.example ? p.name + ": " + event : event + ": " + p.name;
    }

    /** What a tap opens, or null for the app as it was left. */
    private static String warningPage(JSONObject cfg, JSONObject props, Place p) {
        return CanadaText.is(props) ? CanadaText.page(props, serverBase(cfg), p.lat, p.lon, p.name) : null;
    }

    private static String warningBody(Context ctx, JSONObject cfg, JSONObject props, Place p, List<JSONObject> all, long now) {
        return WarningText.body(props, all, now, PlaceClock.at(p.lat, p.lon), Lang.spanish(cfg), WeatherWidgetData.use24Hour(ctx), p.example, p.name);
    }

    /** Waits until it's on the phone's storage: what follows may be the end of the app. */
    private static void writeTold(Context ctx, JSONObject told, JSONObject levels, JSONObject spots) {
        prefs(ctx).edit().putString(SEEN_ALERTS, told.toString()).putString(SEEN_ALERT_LEVELS, levels.toString()).putString(SEEN_ALERT_SPOTS, spots.toString()).commit();
    }

    // ---- Lightning ----------------------------------------------------------

    /**
     * Fetches the strike-density map for a square around the place and finds
     * the nearest lit pixel. Returns true when a notification was sent.
     */
    private static boolean checkLightning(Context ctx, JSONObject cfg, Place p, double radiusKm, long now) throws Exception {
        JSONObject last = readJson(ctx, LIGHTNING_AT);
        StormRules.Told told = StormRules.lightning(last, p.id, p.lat, p.lon, now, LIGHTNING_COOLDOWN_MS);
        if (told == StormRules.Told.YES) return false;
        Double nearest = nearestLightningKm(p.lat, p.lon, radiusKm);
        if (told == StormRules.Told.LOOK && nearest == null) {
            StormRules.clear(last, p.id);
            writeJson(ctx, LIGHTNING_AT, last);
        }
        if (told == StormRules.Told.LOOK || nearest == null) return false;
        boolean mi = Units.miles(cfg);
        boolean es = Lang.spanish(cfg);
        double d = mi ? nearest / 1.609 : nearest;
        String unit = mi ? "mi" : "km";
        String dist = d < 1.5
                ? (mi ? Lang.pick(es, "within a mile", "a menos de una milla") : Lang.pick(es, "within a kilometre", "a menos de un kilómetro"))
                : Lang.fill(Lang.pick(es, "about {n} {unit} away", "a cerca de {n} {unit}"), "n", Math.round(d), "unit", unit);
        boolean shown = Notifier.show(ctx, id("lightning:" + spot(p) + ":" + (now / LIGHTNING_COOLDOWN_MS)), Notifier.LIGHTNING,
                Lang.fill(Lang.pick(es, "Lightning near {place}", "Rayos cerca de {place}"), "place", p.name),
                Lang.fill(Lang.pick(es, "Lightning detected {distance} in the last 15 minutes. When thunder roars, go indoors.",
                        "Se detectaron rayos {distance} en los últimos 15 minutos. Si oyes truenos, entra a un lugar cerrado."), "distance", dist));
        // Only what was shown counts as told: one Android refused comes with the next check.
        if (!shown) return false;
        StormRules.tellLightning(last, p.id, spot(p), now, LIGHTNING_COOLDOWN_MS);
        writeJson(ctx, LIGHTNING_AT, last);
        return true;
    }

    /** Distance in km to the nearest lightning within the radius, or null. */
    static Double nearestLightningKm(double lat, double lon, double radiusKm) throws Exception {
        final int size = 64;
        // Web Mercator stretches distances by 1/cos(lat).
        double half = radiusKm * 1000 / Math.cos(Math.toRadians(lat));
        double x = Math.toRadians(lon) * 6378137.0;
        double y = Math.log(Math.tan(Math.PI / 4 + Math.toRadians(lat) / 2)) * 6378137.0;
        String bbox = (x - half) + "," + (y - half) + "," + (x + half) + "," + (y + half);
        String url = LIGHTNING_WMS + "?service=WMS&version=1.3.0&request=GetMap&layers=ldn_lightning_strike_density&styles="
                + "&format=image/png&transparent=true&crs=EPSG:3857&width=" + size + "&height=" + size
                + "&bbox=" + bbox + "&_=" + (System.currentTimeMillis() / (5 * 60_000L));
        byte[] png = getBytes(url, "image/png");
        Bitmap bmp = BitmapFactory.decodeByteArray(png, 0, png.length);
        if (bmp == null) throw new IOException("not an image");
        double kmPerPx = 2 * radiusKm / size;
        double best = Double.MAX_VALUE;
        for (int py = 0; py < bmp.getHeight(); py++) {
            for (int px = 0; px < bmp.getWidth(); px++) {
                if ((bmp.getPixel(px, py) >>> 24) < 16) continue;
                double dx = (px + 0.5 - size / 2.0) * kmPerPx;
                double dy = (py + 0.5 - size / 2.0) * kmPerPx;
                best = Math.min(best, Math.sqrt(dx * dx + dy * dy));
            }
        }
        bmp.recycle();
        return best <= radiusKm ? best : null;
    }

    // ---- Spotter reports ----------------------------------------------------

    private static final String[] SEVERE_CATEGORIES = {"tornado", "hail", "wind", "flooding"};
    private static final String[] CATEGORY_LABELS = {"Tornado or funnel cloud", "Hail", "Wind damage", "Flooding"};
    private static final String[] CATEGORY_LABELS_ES = {"Tornado o nube embudo", "Granizo", "Daños por viento", "Inundación"};

    private static int checkSpotter(Context ctx, JSONObject cfg, JSONObject community, List<Place> places, double radiusKm, long now) throws Exception {
        String base = cleanBase(community.optString("url"));
        if (base == null) return 0;
        boolean es = Lang.spanish(cfg);
        String self = str(community, "username").toLowerCase(Locale.US);
        JSONArray mutedArr = community.optJSONArray("muted");
        List<String> muted = new ArrayList<>();
        if (mutedArr != null) for (int i = 0; i < mutedArr.length(); i++) muted.add(mutedArr.optString(i).toLowerCase(Locale.US));

        JSONObject seen = readJson(ctx, SEEN_REPORTS);
        boolean mi = Units.miles(cfg);
        int sent = 0;
        for (Place p : places) {
            String url = base + "/api/posts?sort=nearby&lat=" + fmt(p.lat) + "&lon=" + fmt(p.lon) + "&radiusKm=" + Math.round(radiusKm);
            JSONArray posts;
            try {
                posts = new JSONObject(get(url, "application/json")).optJSONArray("posts");
            } catch (Exception e) {
                // This place's request failed; the others' reports, and what's been told, still count.
                continue;
            }
            if (posts == null) continue;
            for (int i = 0; i < posts.length(); i++) {
                JSONObject post = posts.optJSONObject(i);
                if (post == null) continue;
                String postId = str(post, "id");
                long created = post.optLong("createdAt", 0);
                if (postId.isEmpty() || seen.has(postId) || now - created > REPORT_MAX_AGE_MS) continue;
                JSONObject author = post.optJSONObject("author");
                String username = str(author, "username").toLowerCase(Locale.US);
                if (username.equals(self) || muted.contains(username)) continue;
                String cat = str(post, "category");
                int severity = post.optInt("severity", 0);
                int idx = indexOf(SEVERE_CATEGORIES, cat);
                if (idx < 0 && severity < 2) continue;
                seen.put(postId, created);
                double km = post.optDouble("distanceKm", 0);
                double d = mi ? km / 1.609 : km;
                String what = idx >= 0 ? (es ? CATEGORY_LABELS_ES[idx] : CATEGORY_LABELS[idx])
                        : (severity >= 3 ? Lang.pick(es, "Dangerous weather", "Tiempo peligroso") : Lang.pick(es, "Significant weather", "Tiempo significativo"));
                String title = d < 1
                        ? Lang.fill(Lang.pick(es, "{what} reported nearby", "Reporte cerca de ti: {what}"), "what", what)
                        : Lang.fill(Lang.pick(es, "{what} reported {n} {unit} from {place}", "Reporte a {n} {unit} de {place}: {what}"),
                                "what", what, "n", Math.round(d), "unit", mi ? "mi" : "km", "place", p.name);
                String text = str(post, "body").replaceAll("\\s+", " ").trim();
                if (text.length() > 140) text = text.substring(0, 137) + "…";
                String name = str(author, "displayName").isEmpty() ? Lang.pick(es, "A spotter", "Un observador") : str(author, "displayName");
                String said = name + ": " + text;
                // Nothing backs it up yet: told at once, and told that. The server decides (needsCaution in lib/report-check).
                if (post.optBoolean("unconfirmed")) said = Lang.pick(es, "Not confirmed yet.", "Aún sin confirmar.") + " " + said;
                if (Notifier.show(ctx, id("report:" + postId), Notifier.SPOTTER, title, said)) sent++;
            }
        }
        Iterator<String> it = seen.keys();
        List<String> stale = new ArrayList<>();
        while (it.hasNext()) {
            String k = it.next();
            if (now - seen.optLong(k, 0) > 24 * HOUR) stale.add(k);
        }
        for (String k : stale) seen.remove(k);
        writeJson(ctx, SEEN_REPORTS, seen);
        return sent;
    }

    // ---- Morning briefing ---------------------------------------------------

    /** Minutes after midnight for "HH:MM", or 7:00. */
    static int briefingMinutes(JSONObject briefing) {
        String t = briefing.optString("time", "07:00");
        try {
            String[] parts = t.split(":");
            int m = Integer.parseInt(parts[0]) * 60 + Integer.parseInt(parts[1]);
            return m >= 0 && m < 24 * 60 ? m : 7 * 60;
        } catch (Exception e) {
            return 7 * 60;
        }
    }

    /** Today's briefing time on the phone's clock, in epoch ms. */
    static long briefingAt(JSONObject briefing, long now) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        int m = briefingMinutes(briefing);
        c.set(Calendar.HOUR_OF_DAY, m / 60);
        c.set(Calendar.MINUTE, m % 60);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis();
    }

    /** The same clock time a day earlier. */
    private static long dayEarlier(long at) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(at);
        c.add(Calendar.DAY_OF_MONTH, -1);
        return c.getTimeInMillis();
    }

    private static boolean checkBriefing(Context ctx, JSONObject cfg, JSONObject briefing, Place place, boolean warned, long now) throws Exception {
        long at = briefingAt(briefing, now);
        // Before today's time it can still be yesterday's turn: 11:58 PM is often only noticed after midnight.
        if (now < at) at = dayEarlier(at);
        if (now - at > BRIEFING_WINDOW_MS) return false;
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(at));
        SharedPreferences prefs = prefs(ctx);
        if (place == null || today.equals(prefs.getString(BRIEFING_DAY, ""))) return false;

        // What the app says about today; a forecast of our own only when it has stored none lately.
        JSONObject stored = WeatherWidgetData.storedForecast(ctx, place.lat, place.lon, now);
        StoredForecast.Today day = stored != null ? StoredForecast.briefing(stored, now) : fetchToday(place, StoredForecast.modelToday(prefs.getString("forecastModel", "")));
        String body = BriefingText.of(cfg, day, WeatherWidgetData.use24Hour(ctx), warned);
        prefs.edit().putString(BRIEFING_DAY, today).apply();
        return Notifier.show(ctx, id("briefing:" + today), Notifier.BRIEFING,
                Lang.fill(Lang.pick(Lang.spanish(cfg), "Today in {place}", "Hoy en {place}"), "place", place.name), body);
    }

    /** Today from Open-Meteo, for when the app and its background script have stored nothing for the place lately. */
    private static StoredForecast.Today fetchToday(Place p, String model) throws Exception {
        String url = "https://api.open-meteo.com/v1/forecast?latitude=" + fmt(p.lat) + "&longitude=" + fmt(p.lon)
                + "&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,weather_code,cloud_cover_mean,wind_gusts_10m_max,uv_index_max"
                + "&hourly=precipitation_probability,weather_code,precipitation,snowfall,temperature_2m&timezone=auto&forecast_days=1&timeformat=unixtime"
                + (model != null ? "&models=" + model : "");
        JSONObject res = new JSONObject(get(url, "application/json"));
        JSONObject d = res.getJSONObject("daily");
        // Nothing is stored here, so nobody has said that it's the lower 48.
        double from = StoredForecast.rainFrom(null, model);
        StoredForecast.Today t = new StoredForecast.Today();
        t.hiC = d.getJSONArray("temperature_2m_max").optDouble(0, Double.NaN);
        t.loC = d.getJSONArray("temperature_2m_min").optDouble(0, Double.NaN);
        t.pop = d.getJSONArray("precipitation_probability_max").optInt(0, -1);
        t.gustKmh = d.getJSONArray("wind_gusts_10m_max").optDouble(0, Double.NaN);
        t.uv = d.getJSONArray("uv_index_max").optDouble(0, Double.NaN);
        t.rainHour = peakRainHour(res);
        t.hour = StoredForecast.clockHour(System.currentTimeMillis(), res.optLong("utc_offset_seconds", 0));
        StoredForecast.course(t, StoredForecast.snowAt(d.getJSONArray("weather_code").optInt(0, -1), t.loC, from), hoursAhead(res, from), res.optLong("utc_offset_seconds", 0), System.currentTimeMillis());
        // The largest hour's chance, which runs low: as for places elsewhere (someChance in lib/day-chance.ts).
        t.some = 10;
        JSONArray cloud = d.optJSONArray("cloud_cover_mean");
        if (cloud != null) t.code = StoredForecast.sky(t.code, cloud.optDouble(0, Double.NaN));
        t.wet = d.getJSONArray("precipitation_sum").optDouble(0, 0) >= 0.1 || t.code >= 95;
        return t;
    }

    /** Today's hours still to come. */
    private static List<StoredForecast.Hour> hoursAhead(JSONObject f, double from) {
        List<StoredForecast.Hour> out = new ArrayList<>();
        JSONObject h = f.optJSONObject("hourly");
        JSONArray time = h == null ? null : h.optJSONArray("time");
        JSONArray code = h == null ? null : h.optJSONArray("weather_code");
        for (int i = 0; time != null && code != null && i < time.length(); i++) {
            long end = time.optLong(i) * 1000;
            // An hour's code is for what falls up to its time.
            if (i > 0 && end > System.currentTimeMillis()) out.add(StoredForecast.hour(end - 3_600_000L, code.optInt(i, -1), of(h, "precipitation_probability", i), of(h, "precipitation", i), of(h, "snowfall", i), StoredForecast.colder(of(h, "temperature_2m", i - 1), of(h, "temperature_2m", i)), from));
        }
        return out;
    }

    private static double of(JSONObject hourly, String key, int i) {
        JSONArray a = hourly.optJSONArray(key);
        return a == null ? Double.NaN : a.optDouble(i, Double.NaN);
    }

    /** The place's clock hour with the highest rain chance still ahead today, or -1. */
    private static int peakRainHour(JSONObject f) {
        JSONObject h = f.optJSONObject("hourly");
        if (h == null) return -1;
        JSONArray time = h.optJSONArray("time");
        JSONArray pop = h.optJSONArray("precipitation_probability");
        if (time == null || pop == null) return -1;
        long now = System.currentTimeMillis() / 1000;
        int best = -1;
        int bestPop = -1;
        for (int i = 0; i < time.length() && i < pop.length(); i++) {
            // Each chance is for the hour that ends at its time.
            if (time.optLong(i) <= now) continue;
            int v = pop.optInt(i, -1);
            if (v > bestPop) {
                bestPop = v;
                best = i;
            }
        }
        if (best < 0) return -1;
        return StoredForecast.clockHour((time.optLong(best) - 3600) * 1000, f.optInt("utc_offset_seconds", 0));
    }

    // ---- Rain starting soon -------------------------------------------------

    /**
     * Port of lib/weather/rain-outlook.ts rainOutlook for the "starting" case:
     * {startsInMin, endsInMin (-1 past the forecast), peakMm, horizonMin}, or
     * null when it isn't about to start. Each value is the 15 minutes before its time.
     */
    static double[] rainStart(JSONArray times, JSONArray precip, long now) {
        int n = Math.min(times.length(), precip.length());
        int first = -1;
        for (int i = 0; i < n; i++) {
            if (times.optLong(i) * 1000 > now) {
                first = i;
                break;
            }
        }
        if (first < 0) return null;
        int start = first;
        while (start < n && precip.optDouble(start, 0) < WET_MM) start++;
        if (start >= n || start == first) return null; // dry, or already raining
        int stop = start;
        double peak = 0;
        while (stop < n && precip.optDouble(stop, 0) >= WET_MM) peak = Math.max(peak, precip.optDouble(stop++, 0));
        double startsIn = Math.max(0, (times.optLong(start) * 1000 - 15 * 60_000L - now) / 60_000.0);
        // An unknown 15 minutes isn't the end of it: then only as long as the figures go.
        double endsIn = stop < n && !Double.isNaN(precip.optDouble(stop, Double.NaN)) ? Math.max(0, (times.optLong(stop - 1) * 1000 - now) / 60_000.0) : -1;
        double horizon = Math.max(0, (times.optLong(stop < n ? stop - 1 : n - 1) * 1000 - now) / 60_000.0);
        return new double[] {startsIn, endsIn, peak, horizon};
    }

    private static boolean checkRain(Context ctx, JSONObject cfg, JSONObject rain, Place place, long now) throws Exception {
        SharedPreferences prefs = prefs(ctx);
        long last;
        try {
            last = Long.parseLong(prefs.getString(RAIN_AT, "0"));
        } catch (Exception e) {
            last = 0;
        }
        if (place == null || now - last < RAIN_COOLDOWN_MS) return false;

        String url = "https://api.open-meteo.com/v1/forecast?latitude=" + fmt(place.lat) + "&longitude=" + fmt(place.lon)
                + "&minutely_15=precipitation&forecast_minutely_15=13&past_minutely_15=1&current=temperature_2m&timeformat=unixtime&timezone=auto";
        JSONObject f = new JSONObject(get(url, "application/json"));
        JSONObject m = f.optJSONObject("minutely_15");
        if (m == null || m.optJSONArray("time") == null || m.optJSONArray("precipitation") == null) return false;
        double[] o = rainStart(m.getJSONArray("time"), m.getJSONArray("precipitation"), now);
        double lead = clamp(rain.optDouble("leadMin", 30), 15, 60);
        if (o == null || o[0] > lead) return false;

        boolean es = Lang.spanish(cfg);
        JSONObject current = f.optJSONObject("current");
        double t = current == null ? Double.NaN : current.optDouble("temperature_2m", Double.NaN);
        int kind = Double.isNaN(t) ? 0 : t <= 0 ? 1 : t <= 2 ? 2 : 0; // 0 rain, 1 snow, 2 mix
        int intensity = o[2] < 0.6 ? 0 : o[2] < 2 ? 1 : 2;
        String[][] soonEn = {{"Rain starting in about {n} min", "Rain starting in a few minutes"}, {"Snow starting in about {n} min", "Snow starting in a few minutes"}, {"Rain or snow starting in about {n} min", "Rain or snow starting in a few minutes"}};
        String[][] soonEs = {{"Lluvia en unos {n} min", "Lluvia en pocos minutos"}, {"Nieve en unos {n} min", "Nieve en pocos minutos"}, {"Lluvia o nieve en unos {n} min", "Lluvia o nieve en pocos minutos"}};
        String[][] whatEn = {{"Light rain", "Moderate rain", "Heavy rain"}, {"Light snow", "Moderate snow", "Heavy snow"}, {"Light rain or snow", "Rain or snow", "Heavy rain or snow"}};
        String[][] whatEs = {{"Lluvia ligera", "Lluvia moderada", "Lluvia fuerte"}, {"Nieve ligera", "Nieve moderada", "Nieve fuerte"}, {"Lluvia o nieve ligera", "Lluvia o nieve", "Lluvia o nieve fuerte"}};
        String[] soon = (es ? soonEs : soonEn)[kind];
        String title = o[0] < 5 ? soon[1] : Lang.fill(soon[0], "n", roundMinutes(o[0]));
        String what = (es ? whatEs : whatEn)[kind][intensity];
        String body = o[1] < 0
                ? Lang.fill(Lang.pick(es, "{what} at {place}, lasting at least {h} hours.", "{what} en {place}, durante {h} h o más."),
                        "what", what, "place", place.name, "h", Math.max(1, Math.round((o[3] - o[0]) / 60)))
                : Lang.fill(Lang.pick(es, "{what} at {place}, lasting about {n} min.", "{what} en {place}, durante unos {n} min."),
                        "what", what, "place", place.name, "n", roundMinutes(Math.max(15, o[1] - o[0])));
        prefs.edit().putString(RAIN_AT, String.valueOf(now)).apply();
        long startAt = now + Math.round(o[0] * 60_000);
        return Notifier.show(ctx, id("rain:" + place.id + ":" + Math.round(startAt / 900_000.0)), Notifier.RAIN, title, body);
    }

    // ---- Storms heading your way -------------------------------------------

    private static final String[] COMPASS_EN = {"north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"};
    private static final String[] COMPASS_ES = {"el norte", "el noreste", "el este", "el sureste", "el sur", "el suroeste", "el oeste", "el noroeste"};

    private static void appendHail(StringBuilder body, JSONObject storm, double in, JSONObject cfg, boolean es) {
        if (storm.optBoolean("hailUnseen")) body.append(" ").append(Lang.pick(es, "The radar is too far away to tell hail.", "El radar está demasiado lejos para saber si hay granizo."));
        if (in < 0.5) return;
        String size = Units.inches(cfg) ? String.valueOf(Math.round(in * 100) / 100.0).replaceAll("\\.0$", "") + (!es ? " in" : Math.round(in * 100) == 100 ? " pulgada" : " pulgadas") : Math.round(in * 25.4) + " mm";
        body.append(" ").append(Lang.fill(Lang.pick(es, "Hail up to {size} possible.", "Posible granizo de hasta {size}."), "size", size));
    }

    /** For each place, a strong storm due within the hour (from our server; see StormRules), announced once. */
    private static int checkStorms(Context ctx, JSONObject cfg, String server, List<Place> places, long now) throws Exception {
        JSONObject seen = readJson(ctx, STORMS_SEEN);
        boolean es = Lang.spanish(cfg);
        boolean h24 = WeatherWidgetData.use24Hour(ctx);
        String windUnit = Units.of(cfg, "wind", "mph");
        int sent = 0;
        for (Place p : places) {
            JSONArray storms;
            try {
                storms = StormRules.loud(new JSONObject(get(server + "/api/storm-eta?lat=" + fmt(p.lat) + "&lon=" + fmt(p.lon), "application/json")).optJSONArray("storms"));
            } catch (Exception e) {
                // This place's request failed; the others' storms, and what's been told, still count.
                continue;
            }
            JSONObject s = StormRules.toAnnounce(storms, seen, p.id, p.lat, p.lon, now);
            if (s == null) continue;
            // The soonest may be here before the next check: one notification names both.
            JSONObject first = StormRules.toldFirst(storms, s, seen, p.id, p.lat, p.lon, now);

            boolean tvs = !str(s, "tvs").isEmpty();
            int level = s.optInt("level", 0);
            double hail = s.isNull("maxHailIn") ? 0 : s.optDouble("maxHailIn", 0);
            boolean meso = !s.isNull("meso") && s.optInt("meso", 0) > 0;
            String titleEn;
            String titleEs;
            if (tvs) {
                titleEn = "Storm with rotation heading for {place}";
                titleEs = "Tormenta con rotación se dirige a {place}";
            } else if (meso && level >= 3) {
                titleEn = "Rotating storm heading for {place}";
                titleEs = "Tormenta con rotación se dirige a {place}";
            } else if (hail >= 1 || level == 2) {
                titleEn = "Hailstorm heading for {place}";
                titleEs = "Tormenta con granizo se dirige a {place}";
            } else {
                titleEn = "Strong storm heading for {place}";
                titleEs = "Tormenta fuerte se dirige a {place}";
            }
            long arrives = s.optLong("arrivesAt", now);
            // Where it isn't said that it's in the US, it may be across the border, and is mostly "My location".
            PlaceClock there = "US".equals(p.country) ? PlaceClock.at(p.lat, p.lon) : PlaceClock.own();
            int eta = Math.max(1, s.optInt("etaMin", 1));
            StringBuilder body = new StringBuilder(StormRules.vague(s) ? StormRules.maybeSoon(s) ? Lang.pick(es, "Near you within the hour, maybe soon.", "Cerca de ti en menos de una hora, quizá pronto.") : Lang.pick(es, "Near you within the hour.", "Cerca de ti en menos de una hora.") : Lang.fill(Lang.pick(es, "Arriving around {time} (in about {n} min).", "Llega cerca de las {time} (en unos {n} min)."),
                    "time", WarningText.clock(arrives, there, es, h24), "n", roundMinutes(eta)));
            appendHail(body, s, hail, cfg, es);
            double kt = s.optDouble("speedKt", 0);
            if (kt >= 3) {
                int i = (int) (Math.round(((s.optDouble("headingDeg", 0) % 360 + 360) % 360) / 45) % 8);
                body.append(" ").append(Lang.fill(Lang.pick(es, "Moving {dir} at {speed}.", "Se mueve hacia {dir} a {speed}."),
                        "dir", es ? COMPASS_ES[i] : COMPASS_EN[i], "speed", Units.wind(kt * 1.852, windUnit)));
            }
            if (s.optBoolean("turns")) body.append(" ").append(Lang.pick(es, "The radar sees it spinning.", "El radar ve vientos que giran dentro de la tormenta."));
            if (tvs) body.append(" ").append(Lang.pick(es, "Watch for a tornado warning and be ready to take shelter.", "Mantente al tanto por si hay un aviso de tornado y prepárate para refugiarte."));
            // Last, with what it brings: it counts as told from here on. In between, its hail read as the other's.
            if (first != null) {
                int firstLevel = first.optInt("level", 0);
                double firstHail = first.isNull("maxHailIn") ? 0 : first.optDouble("maxHailIn", 0);
                boolean turning = !str(first, "tvs").isEmpty() || (!first.isNull("meso") && first.optInt("meso", 0) > 0 && firstLevel >= 3);
                String line = turning ? Lang.pick(es, "A rotating storm gets here first, around {time} (in about {n} min).", "Antes llega una tormenta con rotación, cerca de las {time} (en unos {n} min).")
                        : firstHail >= 1 || firstLevel == 2 ? Lang.pick(es, "A hailstorm gets here first, around {time} (in about {n} min).", "Antes llega una tormenta con granizo, cerca de las {time} (en unos {n} min).")
                        : StormRules.vague(first) && StormRules.maybeSoon(first) ? Lang.pick(es, "A strong storm comes first, within the hour, maybe soon.", "Antes llega una tormenta fuerte, en menos de una hora, quizá pronto.")
                        : StormRules.vague(first) ? Lang.pick(es, "A strong storm comes first, within the hour.", "Antes llega una tormenta fuerte, en menos de una hora.")
                        : Lang.pick(es, "A strong storm gets here first, around {time} (in about {n} min).", "Antes llega una tormenta fuerte, cerca de las {time} (en unos {n} min).");
                body.append(" ").append(Lang.fill(line, "time", WarningText.clock(first.optLong("arrivesAt", now), there, es, h24), "n", roundMinutes(Math.max(1, first.optInt("etaMin", 1)))));
                appendHail(body, first, firstHail, cfg, es);
                if (first.optBoolean("turns")) body.append(" ").append(Lang.pick(es, "The radar sees it spinning.", "El radar ve vientos que giran dentro de la tormenta."));
            }
            if (!Notifier.show(ctx, id("storm:" + spot(p) + ":" + str(s, "id")), Notifier.STORMS, Lang.fill(Lang.pick(es, titleEn, titleEs), "place", p.name), body.toString())) continue;
            sent++;
            StormRules.tell(seen, p.id, spot(p), s, now);
            if (first != null) StormRules.tell(seen, p.id, spot(p), first, now);
            writeJson(ctx, STORMS_SEEN, seen);
        }
        Iterator<String> it = seen.keys();
        List<String> stale = new ArrayList<>();
        while (it.hasNext()) {
            String k = it.next();
            if (now - StormRules.seenAt(seen, k) > 6 * HOUR) stale.add(k);
        }
        for (String k : stale) seen.remove(k);
        writeJson(ctx, STORMS_SEEN, seen);
        return sent;
    }

    // ---- Activity on your reports ------------------------------------------

    /** Confirmations and comments since the last check, using the sign-in cookie the app's web view holds. */
    private static int checkActivity(Context ctx, JSONObject cfg, String base, long now) throws Exception {
        SharedPreferences prefs = prefs(ctx);
        String raw = prefs.getString(ACTIVITY_SINCE, "");
        if (raw.isEmpty()) {
            // First run: start from now instead of announcing old activity.
            prefs.edit().putString(ACTIVITY_SINCE, String.valueOf(now)).apply();
            return 0;
        }
        long since;
        try {
            since = Long.parseLong(raw);
        } catch (Exception e) {
            since = now;
        }
        String cookie = null;
        try {
            cookie = CookieManager.getInstance().getCookie(base);
        } catch (Exception ignored) {
            // No web view data yet.
        }
        if (cookie == null || cookie.isEmpty()) return 0;
        JSONArray items = new JSONObject(getWithCookie(base + "/api/activity?since=" + since, cookie)).optJSONArray("items");
        if (items == null) return 0;
        boolean es = Lang.spanish(cfg);
        long latest = since;
        int sent = 0;
        for (int i = 0; i < items.length(); i++) latest = Math.max(latest, items.optJSONObject(i) == null ? 0 : items.optJSONObject(i).optLong("at", 0));
        prefs.edit().putString(ACTIVITY_SINCE, String.valueOf(latest)).apply();
        if (items.length() > 5) {
            String title = Lang.fill(items.length() == 1 ? Lang.pick(es, "{n} new reaction to your reports", "{n} nueva reacción a tus reportes")
                    : Lang.pick(es, "{n} new reactions to your reports", "{n} nuevas reacciones a tus reportes"), "n", items.length());
            return Notifier.show(ctx, id("activity:batch:" + latest), Notifier.ACTIVITY, title,
                    Lang.pick(es, "Open Storm Central to see who confirmed or commented.", "Abre Storm Central para ver quién confirmó o comentó.")) ? 1 : 0;
        }
        for (int i = 0; i < items.length(); i++) {
            JSONObject a = items.optJSONObject(i);
            if (a == null) continue;
            JSONObject actor = a.optJSONObject("actor");
            String who = str(actor, "displayName").isEmpty() ? str(actor, "username") : str(actor, "displayName");
            String title;
            String body;
            if ("confirm".equals(str(a, "kind"))) {
                title = Lang.fill(Lang.pick(es, "{who} confirmed your report", "{who} confirmó tu reporte"), "who", who);
                String what = str(a, "postPreview");
                if (what.length() > 60) what = what.substring(0, 57) + "…";
                body = what.isEmpty() ? Lang.pick(es, "Your report is being confirmed by spotters nearby.", "Observadores cercanos están confirmando tu reporte.") : "“" + what + "”";
            } else if ("nws".equals(str(a, "kind"))) {
                title = Lang.pick(es, "The NWS confirmed your report", "El NWS confirmó tu reporte");
                String what = str(a, "postPreview");
                if (what.length() > 60) what = what.substring(0, 57) + "…";
                // 5 is NWS_BONUS in lib/nws-match.ts.
                String counts = Lang.pick(es, "It matches an official NWS storm report and counts as 5 confirmations.",
                        "Coincide con un reporte oficial de tormenta del NWS y cuenta como 5 confirmaciones.");
                body = what.isEmpty() ? counts : "“" + what + "” " + counts;
            } else {
                title = Lang.fill(Lang.pick(es, "{who} commented on your report", "{who} comentó tu reporte"), "who", who);
                body = str(a, "text").replaceAll("\\s+", " ").trim();
                if (body.length() > 140) body = body.substring(0, 137) + "…";
            }
            if (Notifier.show(ctx, id("activity:" + str(a, "id")), Notifier.ACTIVITY, title, body)) sent++;
        }
        return sent;
    }

    // ---- Helpers ------------------------------------------------------------

    /** A string field, or "" when missing or JSON null (optString would return the text "null"). */
    static String str(JSONObject o, String key) {
        return o == null || o.isNull(key) ? "" : o.optString(key, "");
    }

    /** "https://site" without a trailing slash, or null for anything but HTTPS (or the local test server). */
    static String cleanBase(String url) {
        String base = url == null ? "" : url.replaceAll("/+$", "");
        return base.startsWith("https://") || base.startsWith("http://127.0.0.1") ? base : null;
    }

    /** Storm Central's own server from the config, or null. */
    private static String serverBase(JSONObject cfg) {
        return cfg.isNull("server") ? null : cleanBase(cfg.optString("server", ""));
    }

    /** "About 25 min" rounding: exact under 10, then to 5 minutes (lib/weather/rain-outlook.ts roundMinutes). */
    static long roundMinutes(double m) {
        return m < 10 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5;
    }

    private static String fmt(double v) {
        return String.format(Locale.US, "%.3f", v);
    }

    private static double clamp(double v, double lo, double hi) {
        return Double.isNaN(v) ? lo : Math.max(lo, Math.min(hi, v));
    }

    private static int indexOf(String[] arr, String v) {
        for (int i = 0; i < arr.length; i++) if (arr[i].equals(v)) return i;
        return -1;
    }

    /** A stable positive notification id. */
    static int id(String key) {
        return key.hashCode() & 0x7fffffff;
    }

    /** {@link Shown}: without a note, or with one that can't be read, whatever was told counts as shown in another run. */
    private static JSONObject readShown(Context ctx, JSONObject told, JSONObject spots) throws JSONException {
        try {
            return new JSONObject(prefs(ctx).getString(SHOWN_ALERTS, ""));
        } catch (JSONException | ClassCastException e) {
            return Shown.before(told, spots);
        }
    }

    private static JSONObject readJson(Context ctx, String key) {
        try {
            return new JSONObject(prefs(ctx).getString(key, "{}"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static void writeJson(Context ctx, String key, JSONObject value) {
        prefs(ctx).edit().putString(key, value.toString()).commit();
    }

    static String get(String url, String accept) throws IOException {
        return new String(getBytes(url, accept), "UTF-8");
    }

    /** A JSON GET that sends the given Cookie header (our own server only). */
    private static String getWithCookie(String url, String cookie) throws IOException {
        return new String(getBytes(url, "application/json", cookie, null), "UTF-8");
    }

    static byte[] getBytes(String url, String accept) throws IOException {
        return getBytes(url, accept, null, null);
    }

    /** {@code answered}: gets the time by the server's clock, or 0 when it doesn't say. */
    private static byte[] getBytes(String url, String accept, String cookie, long[] answered) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(TIMEOUT_MS);
        c.setReadTimeout(TIMEOUT_MS);
        c.setRequestProperty("User-Agent", UA);
        c.setRequestProperty("Accept", accept);
        if (cookie != null) c.setRequestProperty("Cookie", cookie);
        try {
            int code = c.getResponseCode();
            if (code < 200 || code >= 300) throw new IOException("HTTP " + code);
            if (answered != null) answered[0] = c.getDate();
            try (InputStream in = c.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    if (out.size() > MAX_BYTES) throw new IOException("response too large");
                }
                return out.toByteArray();
            }
        } finally {
            c.disconnect();
        }
    }
}
