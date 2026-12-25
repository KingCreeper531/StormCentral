package io.github.kingcreeper531.stormcentral;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.PowerManager;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * For trying it on a real phone before anyone else gets it: how long each message took and what the phone was doing
 * then, and, when asked to, warnings from places where there are some right now. One place is under a warning a few times
 * a year, and Google only judges an app by many messages.
 *
 * <p>Those others are never shown as warnings: at most as a silent line in the channel for tests.
 */
final class PushTrial {

    private static final String FOLLOW = "trial";
    private static final String POINTS = "trial-points";
    private static final String CHOSEN_AT = "trial-chosen-at";
    private static final String LOG = "trial-log";
    /** Which warnings have come, in the form of {@link WarningRules}, to find those that never did. */
    private static final String CAME = "trial-came";
    private static final String CAME_LEVELS = "trial-came-levels";
    private static final String MISSED = "trial-missed";
    /** How many tests were asked for: one that never comes leaves no other trace. */
    private static final String TESTS = "trial-tests";
    private static final String OPENED_AT = "trial-opened-at";
    /** The last regular check, and the longest that one was away from the next: that is how good the backup is. */
    private static final String CHECKED_AT = "trial-checked-at";
    private static final String PAUSE = "trial-pause";

    private static final long HOUR = 3_600_000L;
    /** So many places besides one's own. */
    private static final int FOLLOWED = 12;
    private static final int LOG_MAX = 600;
    /** One this old that hasn't come counts as missed. */
    private static final long GIVE_UP_MS = 10 * 60_000L;
    private static final String PLACE = "trial";

    /** What the phone was doing (src/lib/native/push-trial.ts). */
    private static final int IN_USE = 1;
    private static final int ASLEEP = 2;
    private static final int SAVER = 4;
    private static final int MOBILE = 8;
    private static final int RESTARTED = 16;
    private static final int LOWERED = 32;
    private static final int SHOWN = 64;
    private static final int TEST = 128;

    /** The warnings that come with an outline. The whole list would be ten times as long. */
    private static final String WARNINGS_NOW = "https://api.weather.gov/alerts/active?status=actual&message_type=alert,update&event="
            + "Tornado%20Warning,Severe%20Thunderstorm%20Warning,Flash%20Flood%20Warning,Flood%20Warning,Special%20Marine%20Warning,Snow%20Squall%20Warning,Dust%20Storm%20Warning,Extreme%20Wind%20Warning";

    private PushTrial() {}

    static void follow(Context ctx, boolean on) {
        SharedPreferences state = PushState.of(ctx);
        if (on) state.edit().putBoolean(FOLLOW, true).remove(CHOSEN_AT).commit();
        else stop(state);
        PushRegistration.changed(ctx);
    }

    static void stop(SharedPreferences state) {
        state.edit().remove(FOLLOW).remove(POINTS).remove(CHOSEN_AT).remove(CAME).remove(CAME_LEVELS).commit();
    }

    static void startOver(Context ctx) {
        PushState.of(ctx).edit().remove(LOG).remove(TESTS).remove(MISSED).remove(CHECKED_AT).remove(PAUSE).remove(PushState.UNREADABLE).commit();
    }

    static JSONObject status(SharedPreferences state) throws JSONException {
        return new JSONObject().put("follow", state.getBoolean(FOLLOW, false)).put("places", points(state).size())
                .put("missed", state.getInt(MISSED, 0)).put("tests", state.getInt(TESTS, 0)).put("pause", state.getLong(PAUSE, 0)).put("log", list(state, LOG));
    }

    private static JSONArray list(SharedPreferences state, String key) {
        try {
            return new JSONArray(state.getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    // ---- Noting what came -----------------------------------------------------

    /** The app came to the front. */
    static void opened(Context ctx) {
        SharedPreferences state = PushState.of(ctx);
        if (state.getBoolean(PushState.ON, false)) state.edit().putLong(OPENED_AT, System.currentTimeMillis()).apply();
    }

    static void asked(SharedPreferences state) {
        state.edit().putInt(TESTS, state.getInt(TESTS, 0) + 1).commit();
    }

    /** A regular check has just ended. */
    static void checked(Context ctx, long now) {
        SharedPreferences state = PushState.of(ctx);
        if (!state.getBoolean(PushState.ON, false)) {
            if (state.contains(CHECKED_AT)) state.edit().remove(CHECKED_AT).apply();
            return;
        }
        long pause = now - state.getLong(CHECKED_AT, now);
        state.edit().putLong(CHECKED_AT, now).putLong(PAUSE, Math.max(pause, state.getLong(PAUSE, 0))).apply();
    }

    static void note(Context ctx, SharedPreferences state, PushMessage m, long took, boolean lowered, boolean shown, long now) {
        try {
            int what = doing(ctx, state, now) | (lowered ? LOWERED : 0);
            if (m.kind == PushMessage.Kind.TEST) {
                what |= TEST;
            } else if (state.getBoolean(FOLLOW, false)) {
                // By our server's clock, as for a warning of one's own.
                long theirs = now + state.getLong(PushState.CLOCK, 0);
                came(state, m.warning, theirs);
                if (!shown) shown = showElsewhere(ctx, state, m, took, theirs);
            }
            JSONArray log = list(state, LOG).put(new JSONArray().put(now).put(took).put(what | (shown ? SHOWN : 0)));
            while (log.length() > LOG_MAX) log.remove(0);
            state.edit().putString(LOG, log.toString()).commit();
        } catch (JSONException | RuntimeException e) {
            // Only the trial's numbers.
        }
    }

    /** Something to see for a followed place, as there would be for one's own. */
    private static boolean showElsewhere(Context ctx, SharedPreferences state, PushMessage m, long took, long now) {
        if (!WarningRules.inEffect(m.warning, now)) return false;
        for (AlertsWorker.Place p : points(state)) {
            if (!m.covers(p.lat, p.lon, Collections.emptySet())) continue;
            boolean es = Lang.spanish(AlertsWorker.readConfig(ctx));
            return Notifier.showSilently(ctx, AlertsWorker.id("push-elsewhere"), Notifier.TEST, Lang.pick(es, "Trial, not for your places", "Ensayo, no es para tus lugares"),
                    Lang.fill(Lang.pick(es, "A message about somewhere else took {n} s.", "Un mensaje sobre otro lugar tardó {n} s."), "n", Math.round(took / 1000.0)));
        }
        return false;
    }

    private static int doing(Context ctx, SharedPreferences state, long now) {
        int what = 0;
        PowerManager power = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        if (power != null) what |= (power.isInteractive() ? IN_USE : 0) | (power.isDeviceIdleMode() ? ASLEEP : 0) | (power.isPowerSaveMode() ? SAVER : 0);
        ConnectivityManager net = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        Network active = net == null ? null : net.getActiveNetwork();
        NetworkCapabilities on = active == null ? null : net.getNetworkCapabilities(active);
        if (on != null && on.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) what |= MOBILE;
        long started = now - SystemClock.elapsedRealtime();
        if (state.getLong(OPENED_AT, now) < started) what |= RESTARTED;
        return what;
    }

    // ---- Where there are warnings right now -----------------------------------

    /** The followed places, one in each map square. */
    static List<AlertsWorker.Place> points(SharedPreferences state) {
        List<AlertsWorker.Place> out = new ArrayList<>();
        JSONArray all = state.getBoolean(FOLLOW, false) ? list(state, POINTS) : new JSONArray();
        for (int i = 0; i + 1 < all.length(); i += 2) out.add(new AlertsWorker.Place(PLACE, "", all.optDouble(i), all.optDouble(i + 1), false, ""));
        return out;
    }

    /** Every hour, since storms move on. */
    static boolean due(SharedPreferences state, long now) {
        return state.getBoolean(FOLLOW, false) && PushRegistration.older(state, CHOSEN_AT, HOUR - 60_000, now);
    }

    /** Looks for warnings that should have come and didn't, and then moves on to where the newest are. */
    static void refresh(SharedPreferences state, JSONObject cfg, List<AlertsWorker.Place> own, long now) {
        state.edit().putLong(CHOSEN_AT, now).commit();
        try {
            compareAndMove(state, cfg, own, now, state.getLong(PushState.CLOCK, 0));
        } catch (IOException | JSONException e) {
            // The same places for another hour.
        }
    }

    private static void compareAndMove(SharedPreferences state, JSONObject cfg, List<AlertsWorker.Place> own, long phone, long ahead) throws IOException, JSONException {
        long now = phone + ahead;
        JSONArray found = new JSONObject(AlertsWorker.get(WARNINGS_NOW, "application/geo+json")).getJSONArray("features");
        JSONObject settings = cfg.getJSONObject("settings");
        List<JSONObject> warnings = new ArrayList<>();
        for (int i = 0; i < found.length(); i++) {
            JSONObject f = found.optJSONObject(i);
            JSONObject props = f == null ? null : f.optJSONObject("properties");
            if (props != null && f.optJSONObject("geometry") != null && WarningRules.inEffect(props, now) && WarningRules.wanted(props, settings)) warnings.add(f);
        }
        List<AlertsWorker.Place> followed = new ArrayList<>(own);
        followed.addAll(points(state));
        // Those issued before our server knew of these places, or a moment ago, prove nothing.
        long since = state.getLong(PushState.SENT_AT, phone) + ahead + 60_000;
        int missed = 0;
        for (JSONObject f : at(followed, warnings)) {
            JSONObject props = f.getJSONObject("properties");
            long sent = IsoTime.parse(props.optString("sent"));
            if (sent > since && sent < now - GIVE_UP_MS) missed += came(state, props, now);
        }

        // The newest first: the squares of the middles of their outlines.
        Collections.sort(warnings, (a, b) -> Long.compare(IsoTime.parse(b.optJSONObject("properties").optString("sent")), IsoTime.parse(a.optJSONObject("properties").optString("sent"))));
        Set<String> squares = new HashSet<>();
        for (AlertsWorker.Place p : own) squares.add(PushMessage.square(p.lat, p.lon));
        JSONArray points = new JSONArray();
        for (JSONObject f : warnings) {
            double[] middle = middle(f.getJSONObject("geometry"));
            if (squares.size() >= PushRegistration.MAX_SQUARES || points.length() >= 2 * FOLLOWED) break;
            if (middle != null && squares.add(PushMessage.square(middle[0], middle[1]))) points.put(middle[0]).put(middle[1]);
        }
        state.edit().putString(POINTS, points.toString()).putInt(MISSED, state.getInt(MISSED, 0) + missed).commit();
        // What's there already doesn't come again.
        for (JSONObject f : at(points(state), warnings)) came(state, f.getJSONObject("properties"), now);
    }

    /** Those with one of the places inside. */
    private static List<JSONObject> at(List<AlertsWorker.Place> places, List<JSONObject> warnings) throws JSONException {
        List<JSONObject> out = new ArrayList<>();
        for (JSONObject f : warnings) {
            for (AlertsWorker.Place p : places) {
                if (!PushMessage.within(PushMessage.outline(f.getJSONObject("geometry")), p.lat, p.lon)) continue;
                out.add(f);
                break;
            }
        }
        return out;
    }

    /** Notes a warning as come. 1 when it hadn't, or not as dangerous, else 0. */
    private static int came(SharedPreferences state, JSONObject warning, long now) throws JSONException {
        JSONObject told = PushState.json(state, CAME);
        JSONObject levels = PushState.json(state, CAME_LEVELS);
        int news = 0;
        for (WarningRules.News n : WarningRules.newsFor(told, levels, Collections.singletonList(warning), PLACE, now)) {
            news++;
            WarningRules.remember(told, levels, n);
        }
        WarningRules.forget(told, levels, now);
        state.edit().putString(CAME, told.toString()).putString(CAME_LEVELS, levels.toString()).commit();
        return news;
    }

    private static double[] middle(JSONObject geometry) throws JSONException {
        double[][] rings = PushMessage.outline(geometry);
        if (rings.length == 0 || rings[0].length < 6) return null;
        double lat = 0;
        double lon = 0;
        for (int i = 0; i + 1 < rings[0].length; i += 2) {
            lat += rings[0][i];
            lon += rings[0][i + 1];
        }
        int corners = rings[0].length / 2;
        // To the thousandth, for the file.
        return new double[] {Math.rint(lat / corners * 1000) / 1000, Math.rint(lon / corners * 1000) / 1000};
    }
}
