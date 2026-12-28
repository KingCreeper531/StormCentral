package io.github.kingcreeper531.stormcentral;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.SystemClock;

import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * What Google Play services bring from our server, with the app closed and the phone asleep. Whatever comes counts for
 * nothing until {@link PushCrypto} has opened it with this phone's keys and {@link PushMessage} has checked it.
 *
 * <p>There are about ten seconds for each, so a warning is shown from the message alone, without waiting for the network.
 * What it can't tell from that, the regular check finds out right after ({@link AlertsScheduler#look}). Only for one that
 * comes late ({@link PushMessage#late}) the National Weather Service is asked first what is still going on there. If that
 * takes too long, it's shown from the message after all: better one that has just ended than none.
 */
public final class PushReceiver extends BroadcastReceiver {

    /** One after another, in the order they came: the most dangerous first. */
    private static final ExecutorService ONE = Executors.newSingleThreadExecutor();
    private static final ExecutorService ASK = Executors.newCachedThreadPool();
    /** So long after a message came, the answer about a late one has to be there. */
    private static final long WAIT_MS = 7_000L;
    /** Late messages come together, when the phone is back: one answer about a place is for all of them. */
    private static final long SHARED_MS = 30_000L;
    /** By place: when it was last asked about, and how many warnings that has told. */
    private static final Map<String, Asked> ASKED = new HashMap<>();

    @Override
    public void onReceive(Context context, Intent intent) {
        Context ctx = context.getApplicationContext();
        byte[] sealed;
        boolean lowered;
        try {
            if ("com.google.android.c2dm.intent.REGISTRATION".equals(intent.getAction())) {
                PushRegistration.fromGoogle(ctx, intent.getStringExtra("registration_id"));
                return;
            }
            String to = intent.getStringExtra("subtype");
            if (!"com.google.android.c2dm.intent.RECEIVE".equals(intent.getAction()) || to == null
                    || !to.equals("wp:" + PushState.of(ctx).getString(PushState.CHANNEL, null))) return;
            sealed = intent.getByteArrayExtra("rawData");
            // Google makes an app's urgent messages wait when too many of them show nothing.
            String asked = intent.getStringExtra("google.original_priority");
            String given = intent.getStringExtra("google.delivered_priority");
            lowered = "high".equals(asked) && given != null && !"high".equals(given);
        } catch (RuntimeException e) {
            // Extras that can't be unpacked: not from Google.
            return;
        }
        if (isOrderedBroadcast()) setResultCode(Activity.RESULT_OK);
        PendingResult pending = goAsync();
        long until = SystemClock.elapsedRealtime() + WAIT_MS;
        ONE.execute(() -> {
            try {
                handle(ctx, sealed, lowered, System.currentTimeMillis(), until);
            } finally {
                pending.finish();
            }
        });
    }

    /** {@code until}: when it has to be done, by the time since the phone started. */
    static void handle(Context ctx, byte[] sealed, boolean lowered, long now, long until) {
        SharedPreferences state = PushState.of(ctx);
        // Switched off, and our server doesn't know yet.
        if (!state.getBoolean(PushState.ON, false)) return;
        PushMessage m;
        try {
            byte[] text = PushCrypto.open(sealed == null ? new byte[0] : sealed, PushCrypto.privateKey(PushState.bytes(state, PushState.PRIVATE)), PushState.bytes(state, PushState.PUBLIC), PushState.bytes(state, PushState.SECRET));
            m = PushMessage.read(new String(text, StandardCharsets.UTF_8));
        } catch (GeneralSecurityException | RuntimeException e) {
            state.edit().putInt(PushState.UNREADABLE, state.getInt(PushState.UNREADABLE, 0) + 1).commit();
            AlertsScheduler.look(ctx);
            return;
        }
        if (m.kind == PushMessage.Kind.LOOK) {
            AlertsScheduler.look(ctx);
            return;
        }
        long took = Math.max(0, now + state.getLong(PushState.CLOCK, 0) - m.at);
        boolean shown;
        try {
            shown = m.kind == PushMessage.Kind.TEST ? showTest(ctx, took) : tell(ctx, state, m, now + state.getLong(PushState.CLOCK, 0), until);
        } catch (JSONException | RuntimeException e) {
            shown = false;
            AlertsScheduler.look(ctx);
        }
        SharedPreferences.Editor e = state.edit().putLong(PushState.LAST_AT, now).putLong(PushState.LAST_TOOK, took);
        if (m.kind == PushMessage.Kind.TEST) e.putLong(PushState.TEST_AT, m.at).putLong(PushState.TEST_TOOK, took);
        e.commit();
        PushTrial.note(ctx, state, m, took, lowered, shown, now);
    }

    /** Never in the channel of the warnings, never with the name of one, and noted nowhere as told. */
    private static boolean showTest(Context ctx, long took) {
        boolean es = Lang.spanish(AlertsWorker.readConfig(ctx));
        return Notifier.show(ctx, AlertsWorker.id("push-test"), Notifier.TEST, Lang.pick(es, "TEST, not a warning", "PRUEBA, no es un aviso"),
                Lang.fill(Lang.pick(es, "This message from our server took {n} s. Warnings can come the same way.", "Este mensaje de nuestro servidor tardó {n} s. Los avisos pueden llegar del mismo modo."), "n", Math.round(took / 1000.0)));
    }

    /**
     * Tells about a warning wherever it covers a watched place, by the same rules and words as the regular check.
     * {@code now}: by our server's clock. With a phone's own that is wrong, one that has just begun could seem over.
     */
    private static boolean tell(Context ctx, SharedPreferences state, PushMessage m, long now, long until) throws JSONException {
        JSONObject cfg = AlertsWorker.readConfig(ctx);
        JSONObject settings = cfg == null ? null : cfg.optJSONObject("settings");
        if (settings == null || !settings.optBoolean("enabled", false) || !WarningRules.wanted(m.warning, settings)) return false;
        // One that comes late and should be over by now may have been extended.
        if (!m.late(now) && !WarningRules.inEffect(m.warning, now)) return false;
        // Our server's clock is as it was when this phone last asked. Over by the phone's own, the difference may be an old one.
        boolean ask = m.late(now) || !WarningRules.inEffect(m.warning, System.currentTimeMillis());
        // Only an outline says that a place is in it. By its zones, a warning is for more than its area.
        m.warning.put(NightRules.AREA, m.area());
        AlertsWorker.takeOver(ctx, cfg, now);
        int shown = 0;
        boolean unsure = false;
        Map<AlertsWorker.Place, Future<Integer>> late = new LinkedHashMap<>();
        for (AlertsWorker.Place p : AlertsWorker.watched(cfg)) {
            Set<String> zones = m.goesByZones() ? PushZones.of(state, p) : Collections.emptySet();
            if (zones == null) unsure = true;
            else if (!m.covers(p.lat, p.lon, zones)) continue;
            else if (ask) late.put(p, ask(ctx, cfg, settings, p));
            else shown += AlertsWorker.announce(ctx, cfg, p, Collections.singletonList(m.warning), null, now, IsoTime.NONE);
        }
        for (Map.Entry<AlertsWorker.Place, Future<Integer>> e : late.entrySet()) {
            Integer told = answer(e.getValue(), until);
            // The regular check takes it back if it's over.
            if (told == null) unsure = true;
            shown += told != null ? told : AlertsWorker.announce(ctx, cfg, e.getKey(), Collections.singletonList(m.warning), null, now, IsoTime.NONE);
        }
        if (unsure) AlertsScheduler.look(ctx);
        return shown > 0;
    }

    private static final class Asked {
        final long at;
        final Future<Integer> told;

        Asked(long at, Future<Integer> told) {
            this.at = at;
            this.told = told;
        }
    }

    /** Has a place checked the way the regular check does it, which tells what is news there. Only {@link #ONE} calls this. */
    private static Future<Integer> ask(Context ctx, JSONObject cfg, JSONObject settings, AlertsWorker.Place p) {
        long now = SystemClock.elapsedRealtime();
        String key = p.id + "@" + p.lat + "," + p.lon;
        Asked before = ASKED.get(key);
        if (before != null && now - before.at < SHARED_MS) return before.told;
        Future<Integer> told = ASK.submit(() -> {
            int[] r = AlertsWorker.checkWarnings(ctx, cfg, settings, p, System.currentTimeMillis());
            // Our server's part of a list doesn't say that a warning is over: as if nobody had been asked.
            if (r[6] > 0) throw new java.io.IOException("only a part");
            return r[1];
        });
        ASKED.put(key, new Asked(now, told));
        return told;
    }

    /** Null when the National Weather Service couldn't be asked in time. */
    private static Integer answer(Future<Integer> told, long until) {
        try {
            return told.get(Math.max(0, until - SystemClock.elapsedRealtime()), TimeUnit.MILLISECONDS);
        } catch (ExecutionException | InterruptedException | TimeoutException e) {
            return null;
        }
    }
}
