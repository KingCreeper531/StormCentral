package io.github.kingcreeper531.stormcentral;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Collections;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * What Google Play services bring from our server, with the app closed and the phone asleep. Whatever comes counts for
 * nothing until {@link PushCrypto} has opened it with this phone's keys and {@link PushMessage} has checked it.
 *
 * <p>There are about ten seconds for each, so nothing here waits for the network: a warning is shown from the message
 * alone. What it can't tell from that, the regular check finds out right after ({@link AlertsScheduler#look}).
 */
public final class PushReceiver extends BroadcastReceiver {

    /** One after another, in the order they came: the most dangerous first. */
    private static final ExecutorService ONE = Executors.newSingleThreadExecutor();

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
        ONE.execute(() -> {
            try {
                handle(ctx, sealed, lowered, System.currentTimeMillis());
            } finally {
                pending.finish();
            }
        });
    }

    static void handle(Context ctx, byte[] sealed, boolean lowered, long now) {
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
            shown = m.kind == PushMessage.Kind.TEST ? showTest(ctx, took) : tell(ctx, state, m, now);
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
        boolean es = Lang.spanish(ctx);
        return Notifier.show(ctx, AlertsWorker.id("push-test"), Notifier.TEST, Lang.pick(es, "TEST, not a warning", "PRUEBA, no es un aviso"),
                Lang.fill(Lang.pick(es, "This message from our server took {n} s. Warnings can come the same way.", "Este mensaje de nuestro servidor tardó {n} s. Los avisos pueden llegar del mismo modo."), "n", Math.round(took / 1000.0)));
    }

    /** Tells about a warning wherever it covers a watched place, by the same rules and words as the regular check. */
    private static boolean tell(Context ctx, SharedPreferences state, PushMessage m, long now) throws JSONException {
        JSONObject cfg = AlertsWorker.readConfig(ctx);
        JSONObject settings = cfg == null ? null : cfg.optJSONObject("settings");
        if (settings == null || !settings.optBoolean("enabled", false) || !WarningRules.inEffect(m.warning, now) || !WarningRules.wanted(m.warning, settings)) return false;
        int shown = 0;
        boolean unsure = false;
        for (AlertsWorker.Place p : AlertsWorker.watched(cfg)) {
            Set<String> zones = m.goesByZones() ? PushZones.of(state, p) : Collections.emptySet();
            if (zones == null) unsure = true;
            else if (m.covers(p.lat, p.lon, zones)) shown += AlertsWorker.announce(ctx, cfg, p, Collections.singletonList(m.warning), now);
        }
        if (unsure) AlertsScheduler.look(ctx);
        return shown > 0;
    }
}
