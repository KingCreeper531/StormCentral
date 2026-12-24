package io.github.kingcreeper531.stormcentral;

import android.annotation.SuppressLint;
import android.app.ActivityManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import org.json.JSONArray;

/**
 * What would keep the alarm for tornado warnings ({@link NightAlarm}) from ringing, being heard or coming in time on this
 * phone, as it's set now. The page names each and offers the page of Android's settings it's on
 * (src/components/alerts/night-alarm.tsx).
 */
final class NightCheck {

    private NightCheck() {}

    /** In the order they matter. */
    static JSONArray problems(Context ctx) {
        JSONArray out = new JSONArray();
        String channel = channel(ctx);
        String quiet = doNotDisturb(ctx);
        String volume = volume(ctx);
        if (unused(ctx)) out.put("unused");
        if (!Notifier.allowed(ctx)) out.put("notifications");
        else if (!channel.isEmpty()) out.put(channel);
        if (!quiet.isEmpty()) out.put(quiet);
        if (!volume.isEmpty()) out.put(volume);
        if (saver(ctx)) out.put("saver");
        if (restricted(ctx)) out.put("restricted");
        else if (!unrestricted(ctx)) out.put("battery");
        if (!screen(ctx)) out.put("screen");
        if (offline(ctx)) out.put("offline");
        if (dataSaver(ctx)) out.put("data");
        return out;
    }

    /** Whether it makes a sound at all, going by the settings. */
    static boolean heard(Context ctx) {
        String quiet = doNotDisturb(ctx);
        AudioManager audio = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        return Notifier.allowed(ctx) && !"channel".equals(channel(ctx)) && !"silence".equals(quiet) && !"noAlarms".equals(quiet)
                && (audio == null || audio.getStreamVolume(AudioManager.STREAM_ALARM) > 0);
    }

    /** "channel": off or without a sound. "channelLow": it rings, but opens nothing. */
    private static String channel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return "";
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        NotificationChannel c = nm == null ? null : nm.getNotificationChannel(NightAlarm.CHANNEL);
        // Not there yet: it's made with everything it needs.
        if (c == null) return "";
        if (c.getImportance() < NotificationManager.IMPORTANCE_DEFAULT || c.getSound() == null || Uri.EMPTY.equals(c.getSound())) return "channel";
        return c.getImportance() < NotificationManager.IMPORTANCE_HIGH ? "channelLow" : "";
    }

    /** "silence": nothing gets through. "noAlarms": it's on without alarms. "noAlarmsLater": it would be, once it's on. "quiet": it's on, and the phone doesn't say what gets through. */
    private static String doNotDisturb(Context ctx) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return "";
        int filter = nm.getCurrentInterruptionFilter();
        if (filter == NotificationManager.INTERRUPTION_FILTER_NONE) return "silence";
        if (filter == NotificationManager.INTERRUPTION_FILTER_ALARMS) return "";
        boolean on = filter == NotificationManager.INTERRUPTION_FILTER_PRIORITY;
        try {
            NotificationManager.Policy policy = on && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? nm.getConsolidatedNotificationPolicy() : nm.getNotificationPolicy();
            // Alarms can be left out from Android 9 on.
            if (policy == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.P || (policy.priorityCategories & NotificationManager.Policy.PRIORITY_CATEGORY_ALARMS) != 0) return "";
            return on ? "noAlarms" : "noAlarmsLater";
        } catch (SecurityException e) {
            // Some phones only tell apps with a special right.
            return on ? "quiet" : "";
        }
    }

    private static String volume(Context ctx) {
        AudioManager audio = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        if (audio == null) return "";
        int least = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? audio.getStreamMinVolume(AudioManager.STREAM_ALARM) : 0;
        return NightRules.volume(audio.getStreamVolume(AudioManager.STREAM_ALARM), least, audio.getStreamMaxVolume(AudioManager.STREAM_ALARM));
    }

    /** Whether it may open its screen over the lock screen. The person can switch that off from Android 14 on. */
    private static boolean screen(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        return nm == null || nm.canUseFullScreenIntent();
    }

    /** Set to "Restricted" in the app's battery settings: nothing runs while it's closed. */
    private static boolean restricted(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false;
        ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
        return am != null && am.isBackgroundRestricted();
    }

    /**
     * Whether Android puts this app away once nobody has opened it for some months: it takes the right to notifications,
     * and neither the checks nor our server's messages reach it any more. On unless it's switched off, from Android 12 on.
     */
    private static boolean unused(Context ctx) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !ctx.getPackageManager().isAutoRevokeWhitelisted();
    }

    /** In flight mode, or without any network: no check and no message comes through. */
    private static boolean offline(Context ctx) {
        ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        return cm != null && cm.getActiveNetwork() == null;
    }

    /** Holds back what runs in the background, also by itself once the battery is low. */
    private static boolean saver(Context ctx) {
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isPowerSaveMode();
    }

    /** Data Saver, or no background data for this app: without Wi-Fi a check in the background gets no network. */
    private static boolean dataSaver(Context ctx) {
        ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        return cm != null && cm.getRestrictBackgroundStatus() == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED;
    }

    static boolean unrestricted(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
    }

    /** The page of Android's settings for one of {@link #problems}, and what comes closest where a phone doesn't have it. */
    @SuppressLint("InlinedApi")
    static Intent[] settings(Context ctx, String problem) {
        Uri app = Uri.parse("package:" + ctx.getPackageName());
        Intent details = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app);
        Intent sound = new Intent(Settings.ACTION_SOUND_SETTINGS);
        Intent all = new Intent(Settings.ACTION_SETTINGS);
        Intent notifications = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
        switch (problem) {
            case "channel":
            case "channelLow":
                Intent channel = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName()).putExtra(Settings.EXTRA_CHANNEL_ID, NightAlarm.CHANNEL);
                return new Intent[] {channel, notifications, details};
            case "silence":
            case "noAlarms":
            case "noAlarmsLater":
            case "quiet":
                // The first has no name in Android's documentation. The second opens a part of the same page.
                return new Intent[] {new Intent("android.settings.ZEN_MODE_SETTINGS"), new Intent(Settings.ACTION_ZEN_MODE_PRIORITY_SETTINGS), sound, all};
            case "volume":
            case "volumeLow":
                return new Intent[] {sound, new Intent(Settings.Panel.ACTION_VOLUME), all};
            case "saver":
                return new Intent[] {new Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS), all};
            case "data":
                return new Intent[] {new Intent(Settings.ACTION_IGNORE_BACKGROUND_DATA_RESTRICTIONS_SETTINGS, app), details, all};
            case "screen":
                return new Intent[] {new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, app), notifications, details};
            case "offline":
                return new Intent[] {new Intent(Settings.ACTION_AIRPLANE_MODE_SETTINGS), new Intent(Settings.ACTION_WIRELESS_SETTINGS), all};
            // The switch for unused apps is on the app's own page too.
            case "unused":
            case "restricted":
                return new Intent[] {details, all};
            default:
                return new Intent[] {notifications, details};
        }
    }
}
