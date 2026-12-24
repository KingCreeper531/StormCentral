package io.github.kingcreeper531.stormcentral;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;

import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Has our server wake this phone when a warning is issued: gets an address for it from Google Play services, and gives
 * our server that address, the phone's public key, which kinds of warnings are wanted and the map squares of the
 * watched places (about 28 by 22 km each). Not the places, no account and no name. {@link PushReceiver} gets what comes.
 *
 * <p>The switch only shows in trial builds ({@code FAST_WARNINGS} in app/build.gradle). The check every 15 minutes
 * goes on as before, whether this works or not.
 */
final class PushRegistration {

    /** Always the main address. The copy of the app elsewhere never sends, and a page can come from either. */
    private static final String SERVER = "https://app.stormcentralwx.com/api/push/";
    private static final String GOOGLE = "com.google.android.gms";
    private static final String WORK = "stormcentral-push";

    private static final long HOUR = 3_600_000L;
    /** Our server drops phones it hasn't heard from in 60 days. */
    private static final long RENEW_MS = 7 * 24 * HOUR;
    /** The most squares our server takes. */
    static final int MAX_SQUARES = 20;
    private static final int TIMEOUT_MS = 15_000;

    /** Google's answer: a number, the channel, and the end of the address. */
    private static final Pattern ANSWER = Pattern.compile("0:([\\w-]+):([\\w:-]{20,900})");
    private static final Pattern PUBLIC_KEY = Pattern.compile("[\\w-]{87}");

    private PushRegistration() {}

    // ---- When -----------------------------------------------------------------

    /** Whether this phone is to be woken at all: the hidden switch, and the settings the regular check goes by. */
    static boolean wanted(Context ctx, JSONObject cfg) {
        JSONObject settings = cfg == null ? null : cfg.optJSONObject("settings");
        return BuildConfig.FAST_WARNINGS && PushState.of(ctx).getBoolean(PushState.ON, false) && google(ctx)
                && settings != null && settings.optBoolean("enabled", false) && Notifier.allowed(ctx)
                && PushMessage.kinds(settings) != 0 && !AlertsWorker.watched(cfg).isEmpty();
    }

    /** Whether Google Play services are there and switched on. */
    static boolean google(Context ctx) {
        try {
            return ctx.getPackageManager().getApplicationInfo(GOOGLE, 0).enabled;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    static void turn(Context ctx, boolean on) {
        PushState.of(ctx).edit().putBoolean(PushState.ON, on).commit();
        soon(ctx, ExistingWorkPolicy.REPLACE);
    }

    /** Starts {@link #settle} when there's something to do. Costs next to nothing when not, so it's asked at every check. */
    static void tend(Context ctx) {
        if (due(ctx, System.currentTimeMillis())) soon(ctx, ExistingWorkPolicy.KEEP);
    }

    /** The same when the settings have changed: without waiting for a retry that's planned for later. */
    static void changed(Context ctx) {
        if (due(ctx, System.currentTimeMillis())) soon(ctx, ExistingWorkPolicy.REPLACE);
    }

    private static void soon(Context ctx, ExistingWorkPolicy policy) {
        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(PushWorker.class)
                .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build();
        WorkManager.getInstance(ctx).enqueueUniqueWork(WORK, policy, req);
    }

    private static boolean due(Context ctx, long now) {
        SharedPreferences state = PushState.of(ctx);
        JSONObject cfg = AlertsWorker.readConfig(ctx);
        if (!wanted(ctx, cfg)) return state.contains(PushState.PRIVATE);
        try {
            return !state.contains(PushState.ADDRESS) ? older(state, PushState.ASKED_AT, HOUR, now)
                    : needsAddress(state, now) || !confirmed(state, cfg)
                    || (!PushZones.fresh(state, AlertsWorker.watched(cfg), now) && older(state, PushState.ZONES_TRIED, HOUR, now))
                    || PushTrial.due(state, now);
        } catch (JSONException e) {
            return false;
        }
    }

    /** Noted longer ago than this, or never. A clock that was set back counts as long ago. */
    static boolean older(SharedPreferences state, String key, long ms, long now) {
        return Math.abs(now - state.getLong(key, 0)) >= ms;
    }

    /** Once a week, to hear about a changed one. While Google doesn't answer, the old one goes on. */
    private static boolean needsAddress(SharedPreferences state, long now) {
        return older(state, PushState.ADDRESS_AT, RENEW_MS, now) && older(state, PushState.ASKED_AT, HOUR, now);
    }

    /** Whether our server has all this as it is now, and has heard so since Google last gave the address. */
    private static boolean confirmed(SharedPreferences state, JSONObject cfg) throws JSONException {
        return registration(state, cfg).toString().equals(state.getString(PushState.SENT, null)) && state.getLong(PushState.SENT_AT, 0) >= state.getLong(PushState.ADDRESS_AT, 0);
    }

    // ---- What -----------------------------------------------------------------

    private static JSONObject registration(SharedPreferences state, JSONObject cfg) throws JSONException {
        JSONObject settings = cfg.getJSONObject("settings");
        TreeSet<String> squares = new TreeSet<>();
        for (AlertsWorker.Place p : AlertsWorker.watched(cfg)) if (squares.size() < MAX_SQUARES) squares.add(PushMessage.square(p.lat, p.lon));
        for (AlertsWorker.Place p : PushTrial.points(state)) if (squares.size() < MAX_SQUARES) squares.add(PushMessage.square(p.lat, p.lon));
        return new JSONObject()
                .put("endpoint", state.getString(PushState.ADDRESS, ""))
                .put("p256dh", state.getString(PushState.PUBLIC, ""))
                .put("auth", state.getString(PushState.SECRET, ""))
                .put("squares", new JSONArray(new ArrayList<>(squares)))
                .put("kinds", PushMessage.kinds(settings))
                .put("level", "all".equals(settings.optString("level", "warnings")) ? 2 : 1);
    }

    // ---- Doing it -------------------------------------------------------------

    /** Brings our server up to date. False when that didn't work yet. */
    static synchronized boolean settle(Context ctx) {
        SharedPreferences state = PushState.of(ctx);
        try {
            JSONObject cfg = AlertsWorker.readConfig(ctx);
            boolean done = wanted(ctx, cfg) ? register(ctx, state, cfg) : unregister(state);
            if (done) state.edit().remove(PushState.PROBLEM).commit();
            return done;
        } catch (IOException e) {
            return problem(state, "server");
        } catch (GeneralSecurityException | JSONException | RuntimeException e) {
            return problem(state, "phone");
        }
    }

    private static boolean problem(SharedPreferences state, String what) {
        state.edit().putString(PushState.PROBLEM, what).commit();
        return false;
    }

    private static boolean register(Context ctx, SharedPreferences state, JSONObject cfg) throws IOException, JSONException, GeneralSecurityException {
        long now = System.currentTimeMillis();
        PushState.ensureKeys(ctx, state);
        List<AlertsWorker.Place> places = AlertsWorker.watched(cfg);
        // First, so that a warning that comes right after can be placed. Without them the phone looks for itself.
        boolean zones = PushZones.fresh(state, places, now) || PushZones.refresh(state, places, now);

        if (!state.contains(PushState.ADDRESS) || needsAddress(state, now)) {
            Answer a = ask(state, "GET", "key", null);
            String key = a.code == 200 ? new JSONObject(a.text).optString("key") : "";
            if (!PUBLIC_KEY.matcher(key).matches()) return refused(state, a);
            // An address made for another key of our server is of no use.
            if (!key.equals(state.getString(PushState.SERVER_KEY, null))) state.edit().remove(PushState.ADDRESS).putString(PushState.SERVER_KEY, key).commit();
            askGoogle(ctx, state, key, now);
            // Goes on in fromGoogle.
            return zones;
        }

        if (PushTrial.due(state, now)) PushTrial.refresh(state, cfg, places, now);
        if (confirmed(state, cfg)) return zones;
        JSONObject wish = registration(state, cfg);
        state.edit().putBoolean(PushState.KNOWN, true).commit();
        Answer a = ask(state, "PUT", "registration", wish);
        if (a.code != 204) return refused(state, a);
        state.edit().putString(PushState.SENT, wish.toString()).putLong(PushState.SENT_AT, System.currentTimeMillis()).commit();
        // For what was issued just before.
        AlertsScheduler.look(ctx);
        return zones;
    }

    /** "off" is no reason to forget the registration: our server says it while its sending is stopped. */
    private static boolean refused(SharedPreferences state, Answer a) {
        return problem(state, a.off() ? "off" : "server");
    }

    /** Only once our server has confirmed that nothing is left there, the phone forgets it too. */
    private static boolean unregister(SharedPreferences state) throws IOException {
        if (state.getBoolean(PushState.KNOWN, false)) {
            Answer a = ask(state, "DELETE", "registration", null);
            if (a.code != 204) return problem(state, "server");
        }
        PushState.forgetRegistration(state);
        PushTrial.stop(state);
        return true;
    }

    /**
     * An address for a server with its own key, the way browsers get theirs. No Firebase project and no library, but
     * Google doesn't describe it for apps: this follows UnifiedPush's embedded FCM distributor.
     */
    private static void askGoogle(Context ctx, SharedPreferences state, String serverKey, long now) {
        state.edit().putLong(PushState.ASKED_AT, now).commit();
        String channel = state.getString(PushState.CHANNEL, "");
        ctx.sendBroadcast(new Intent("com.google.iid.TOKEN_REQUEST").setPackage(GOOGLE)
                .putExtra("scope", "GCM")
                .putExtra("sender", serverKey)
                .putExtra("subscription", serverKey)
                .putExtra("X-subscription", serverKey)
                .putExtra("subtype", "wp:" + channel)
                .putExtra("X-subtype", "wp:" + channel)
                .putExtra("kid", "0:" + channel)
                // Shows Google which app is asking.
                .putExtra("app", PendingIntent.getBroadcast(ctx, 0, new Intent(), PendingIntent.FLAG_IMMUTABLE)));
    }

    /** Google's answer. One that isn't for this phone's channel, a random name only Google was told, counts for nothing. */
    static void fromGoogle(Context ctx, String answer) {
        SharedPreferences state = PushState.of(ctx);
        if (!state.contains(PushState.CHANNEL)) return;
        Matcher m = ANSWER.matcher(answer == null ? "" : answer);
        if (!m.matches()) {
            problem(state, "google");
            return;
        }
        if (!m.group(1).equals(state.getString(PushState.CHANNEL, ""))) return;
        state.edit().putString(PushState.ADDRESS, "https://fcm.googleapis.com/fcm/send/" + m.group(2)).putLong(PushState.ADDRESS_AT, System.currentTimeMillis()).commit();
        soon(ctx, ExistingWorkPolicy.REPLACE);
    }

    // ---- A test, and how it stands --------------------------------------------

    /**
     * Has our server send this phone a message that says it's a test, now or in a minute. "sent", "again" (this phone
     * wasn't registered, and is being now), "limit", "off" or "failed". Not on the main thread.
     */
    static String test(Context ctx, boolean inAMinute) {
        SharedPreferences state = PushState.of(ctx);
        if (!state.contains(PushState.SENT)) return "failed";
        try {
            Answer a = ask(state, "POST", "test", new JSONObject().put("delay", inAMinute ? 60 : 0));
            if (a.code == 200) {
                long at = new JSONObject(a.text).getLong("sentAt");
                // It may have come before this answer.
                if (state.getLong(PushState.TEST_AT, 0) != at) state.edit().putLong(PushState.TEST_AT, at).remove(PushState.TEST_TOOK).commit();
                PushTrial.asked(state);
                return "sent";
            }
            if (a.code == 429) return "limit";
            if (a.off()) return "off";
            if (a.code != 404) return "failed";
            state.edit().remove(PushState.SENT).commit();
            soon(ctx, ExistingWorkPolicy.REPLACE);
            return "again";
        } catch (IOException | JSONException e) {
            return "failed";
        }
    }

    /** For the settings screen (NativePush in src/lib/native/storm-alerts.ts). */
    static JSONObject status(Context ctx) throws JSONException {
        SharedPreferences state = PushState.of(ctx);
        JSONObject cfg = AlertsWorker.readConfig(ctx);
        long now = System.currentTimeMillis();
        boolean on = state.getBoolean(PushState.ON, false);
        boolean ready = on && state.contains(PushState.SENT) && wanted(ctx, cfg) && confirmed(state, cfg);
        String problem = state.getString(PushState.PROBLEM, null);
        if (problem == null && on && !state.contains(PushState.ADDRESS) && state.contains(PushState.ASKED_AT) && older(state, PushState.ASKED_AT, 60_000, now)) problem = "google";
        JSONObject out = new JSONObject()
                .put("on", on)
                .put("state", !google(ctx) ? "noGoogle" : !on ? "off" : !wanted(ctx, cfg) ? "paused" : ready ? "ready" : "waiting")
                // Switched off, and our server hasn't confirmed yet that it has forgotten this phone.
                .put("leaving", !on && state.getBoolean(PushState.KNOWN, false))
                .put("unreadable", state.getInt(PushState.UNREADABLE, 0))
                .put("trial", PushTrial.status(state));
        if (problem != null && !ready) out.put("problem", problem);
        if (state.contains(PushState.LAST_AT)) out.put("last", new JSONObject().put("at", state.getLong(PushState.LAST_AT, 0)).put("took", state.getLong(PushState.LAST_TOOK, 0)));
        if (state.contains(PushState.TEST_AT)) {
            JSONObject test = new JSONObject().put("at", state.getLong(PushState.TEST_AT, 0) - state.getLong(PushState.CLOCK, 0));
            if (state.contains(PushState.TEST_TOOK)) test.put("took", state.getLong(PushState.TEST_TOOK, 0));
            out.put("test", test);
        }
        return out;
    }

    // ---- Our server -----------------------------------------------------------

    private static final class Answer {
        final int code;
        final String text;

        Answer(int code, String text) {
            this.code = code;
            this.text = text;
        }

        /** It sends nothing at the moment. */
        boolean off() {
            try {
                return code == 404 && new JSONObject(text).optBoolean("off", false);
            } catch (JSONException e) {
                return false;
            }
        }
    }

    private static Answer ask(SharedPreferences state, String method, String path, JSONObject body) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(SERVER + path).openConnection();
        try {
            c.setConnectTimeout(TIMEOUT_MS);
            c.setReadTimeout(TIMEOUT_MS);
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setRequestMethod(method);
            c.setRequestProperty("User-Agent", AlertsWorker.UA);
            c.setRequestProperty("Accept", "application/json");
            if (!"GET".equals(method)) c.setRequestProperty("Authorization", "Bearer " + state.getString(PushState.TOKEN, ""));
            long before = System.currentTimeMillis();
            if (body != null) {
                c.setRequestProperty("Content-Type", "application/json");
                c.setDoOutput(true);
                c.getOutputStream().write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int code = c.getResponseCode();
            long after = System.currentTimeMillis();
            // To the second, which is close enough to tell how long a message took.
            long date = c.getDate();
            if (date > 0 && after - before < 5_000) state.edit().putLong(PushState.CLOCK, date + 500 - (before + after) / 2).apply();
            try (InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[1024];
                int n;
                while (in != null && out.size() < 8192 && (n = in.read(buf)) > 0) out.write(buf, 0, n);
                return new Answer(code, out.toString("UTF-8"));
            }
        } finally {
            c.disconnect();
        }
    }
}
