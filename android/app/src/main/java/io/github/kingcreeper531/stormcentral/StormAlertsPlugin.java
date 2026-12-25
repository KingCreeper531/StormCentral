package io.github.kingcreeper531.stormcentral;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

/**
 * The page's handle on native notifications (src/lib/native/storm-alerts.ts):
 * schedule and run checks, send a test, and report whether anything (the
 * permission, battery restrictions) is in the way.
 */
@CapacitorPlugin(name = "StormAlerts")
public class StormAlertsPlugin extends Plugin {

    /** Settings changed: keep the schedule, re-plan the briefing, and check now. */
    @PluginMethod
    public void sync(PluginCall call) {
        Context ctx = getContext();
        Notifier.ensureChannels(ctx);
        AlertsScheduler.ensure(ctx);
        AlertsScheduler.scheduleBriefing(ctx, true);
        AlertsScheduler.runNow(ctx);
        PushRegistration.changed(ctx);
        call.resolve();
    }

    @PluginMethod
    public void test(PluginCall call) {
        boolean es = Lang.spanish(AlertsWorker.readConfig(getContext()));
        boolean shown = Notifier.show(getContext(), 1, Notifier.WARNINGS,
                Lang.pick(es, "Storm Central notifications are working", "Las notificaciones de Storm Central funcionan"),
                Lang.pick(es, "Warnings, lightning and nearby reports for your places will look like this, even when the app is closed.",
                        "Los avisos, rayos y reportes cercanos para tus lugares se verán así, incluso con la app cerrada."));
        JSObject r = new JSObject();
        r.put("shown", shown);
        call.resolve(r);
    }

    @PluginMethod
    public void status(PluginCall call) {
        Context ctx = getContext();
        JSObject r = new JSObject();
        r.put("allowed", Notifier.allowed(ctx));
        r.put("batteryUnrestricted", NightCheck.unrestricted(ctx));
        long last = AlertsWorker.lastRun(ctx);
        r.put("lastRun", last == 0 ? null : last);
        r.put("lastCheck", AlertsWorker.prefs(ctx).getString(AlertsWorker.LAST_CHECK, null));
        r.put("lastResult", AlertsWorker.prefs(ctx).getString(AlertsWorker.LAST_RESULT, null));
        JSArray features = new JSArray();
        for (String f : AlertsWorker.FEATURES) features.put(f);
        r.put("features", features);
        // The page shows its part about this only when it's there: in trial builds.
        if (BuildConfig.FAST_WARNINGS) {
            try {
                r.put("push", PushRegistration.status(ctx));
                r.put("night", NightAlarm.status(ctx));
            } catch (JSONException e) {
                call.reject("Couldn't read how it stands");
                return;
            }
        }
        call.resolve(r);
    }

    /** Whether our server wakes this phone for warnings ({@link PushRegistration}). */
    @PluginMethod
    public void pushSwitch(PluginCall call) {
        if (BuildConfig.FAST_WARNINGS) PushRegistration.turn(getContext(), Boolean.TRUE.equals(call.getBoolean("on", false)));
        call.resolve();
    }

    /** Has our server send a message that says it's a test: now, or in a minute with {@code later}. */
    @PluginMethod
    public void pushTest(PluginCall call) {
        boolean later = Boolean.TRUE.equals(call.getBoolean("later", false));
        // Plugin calls run one after another, and this one waits for the network.
        new Thread(() -> {
            JSObject r = new JSObject();
            r.put("result", BuildConfig.FAST_WARNINGS ? PushRegistration.test(getContext(), later) : "failed");
            call.resolve(r);
        }).start();
    }

    /** {@code follow}: also warnings from elsewhere, see {@link PushTrial}. {@code startOver}: count from zero. */
    @PluginMethod
    public void pushTrial(PluginCall call) {
        Boolean follow = call.getBoolean("follow");
        if (BuildConfig.FAST_WARNINGS && follow != null) PushTrial.follow(getContext(), follow);
        if (BuildConfig.FAST_WARNINGS && Boolean.TRUE.equals(call.getBoolean("startOver", false))) PushTrial.startOver(getContext());
        call.resolve();
    }

    /** Whether tornado warnings ring until somebody is awake ({@link NightAlarm}). */
    @PluginMethod
    public void nightSwitch(PluginCall call) {
        if (BuildConfig.FAST_WARNINGS) NightAlarm.turn(getContext(), Boolean.TRUE.equals(call.getBoolean("on", false)));
        call.resolve();
    }

    /** Rings in ten seconds, as a test. */
    @PluginMethod
    public void nightTest(PluginCall call) {
        if (BuildConfig.FAST_WARNINGS) NightAlarm.test(getContext());
        call.resolve();
    }

    /** Opens the page of Android's settings for what keeps the alarm from ringing ({@link NightCheck#problems}). */
    @PluginMethod
    public void nightSettings(PluginCall call) {
        for (Intent i : NightCheck.settings(getContext(), String.valueOf(call.getString("problem")))) {
            try {
                getContext().startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                call.resolve();
                return;
            } catch (ActivityNotFoundException | SecurityException e) {
                // Not on this phone: the next one.
            }
        }
        call.reject("No such page");
    }

    @PluginMethod
    public void openNotificationSettings(PluginCall call) {
        // The per-app notification screen exists from Android 8; before that, the app's info screen.
        Intent i = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName())
                : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }

    /** Asks Android to stop battery optimization from delaying the checks. */
    @SuppressLint("BatteryLife")
    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        Context ctx = getContext();
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + ctx.getPackageName()))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
        } catch (Exception e) {
            ctx.startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        call.resolve();
    }
}
