package io.github.kingcreeper531.stormcentral;

import android.content.Context;

import com.getcapacitor.Plugin;

/** The GitHub version updates itself from the newest release (AppUpdater). The Google Play version has its own Updates.java. */
final class Updates {
    /** What the page finds out about updates through. */
    static final Class<? extends Plugin> PLUGIN = AppUpdaterPlugin.class;

    private Updates() {}

    /** Keeps the background check for new versions scheduled. */
    static void ensure(Context ctx) {
        UpdateScheduler.ensure(ctx);
    }

    /** After an update: says it's done when the app installed it itself, since an update closes the app. */
    static void replaced(Context ctx) {
        ensure(ctx);
        String state = AppUpdater.prefs(ctx).getString(AppUpdater.PREF_STATE, "");
        AppUpdater.prefs(ctx).edit().putString(AppUpdater.PREF_STATE, "installed").apply();
        if ("installing".equals(state) || "confirm".equals(state)) {
            Notifier.show(ctx, AlertsWorker.id("updated"), Notifier.ALERTS, "Storm Central updated",
                    "You're on version " + AppUpdater.installedVersion(ctx) + ". Tap to open.");
        }
    }
}
