package io.github.kingcreeper531.stormcentral;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.StatusBarNotification;

import androidx.annotation.RequiresApi;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import java.util.HashMap;
import java.util.Map;

/**
 * Posts Storm Central's notifications straight through Android's
 * NotificationManager, with one channel per kind so each can be tuned (or
 * silenced) in the system settings. Used by {@link AlertsWorker} whether the
 * app is open or closed, so there is a single, native delivery path.
 */
final class Notifier {

    static final String WARNINGS = "sc_warnings";
    static final String LIGHTNING = "sc_lightning";
    static final String SPOTTER = "sc_spotter";
    static final String BRIEFING = "sc_briefing";
    static final String ALERTS = "sc_alerts";
    static final String RAIN = "sc_rain";
    static final String STORMS = "sc_storms";
    static final String ACTIVITY = "sc_activity";
    /** Messages of ours that say they're a test ({@link PushReceiver}). Only made when there is one. */
    static final String TEST = "sc_test";

    private static final int ICON_BLUE = 0xFF2A62D8;
    /** Warnings that flash the Glyph lights faster and longer. */
    private static final java.util.regex.Pattern LIFE_THREATENING = java.util.regex.Pattern.compile(
            "tornad[oe]|extreme wind|emergency|particularly dangerous|hurricane warning", java.util.regex.Pattern.CASE_INSENSITIVE);

    private Notifier() {}

    /** Creates the channels (idempotent; Android keeps the user's changes to existing channels). */
    static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;
        // Names follow the app's language (Android keeps the user's sound and importance choices).
        boolean es = Lang.spanish(AlertsWorker.readConfig(context));
        nm.createNotificationChannel(channel(WARNINGS, Lang.pick(es, "Weather warnings", "Avisos meteorológicos"), Lang.pick(es, "NWS warnings for your places", "Avisos del NWS para tus lugares"), NotificationManager.IMPORTANCE_HIGH));
        nm.createNotificationChannel(channel(STORMS, Lang.pick(es, "Storms heading your way", "Tormentas que se acercan"), Lang.pick(es, "Strong storms on radar due to reach your places", "Tormentas fuertes en el radar que llegarán a tus lugares"), NotificationManager.IMPORTANCE_HIGH));
        nm.createNotificationChannel(channel(LIGHTNING, Lang.pick(es, "Lightning nearby", "Rayos cerca"), Lang.pick(es, "Lightning detected near your places", "Rayos detectados cerca de tus lugares"), NotificationManager.IMPORTANCE_HIGH));
        nm.createNotificationChannel(channel(RAIN, Lang.pick(es, "Rain starting soon", "Lluvia en camino"), Lang.pick(es, "Rain or snow about to start where you are", "Lluvia o nieve a punto de empezar donde estás"), NotificationManager.IMPORTANCE_DEFAULT));
        nm.createNotificationChannel(channel(SPOTTER, Lang.pick(es, "Nearby spotter reports", "Reportes de observadores cercanos"), Lang.pick(es, "Severe weather reported by spotters near you", "Tiempo severo reportado por observadores cerca de ti"), NotificationManager.IMPORTANCE_DEFAULT));
        nm.createNotificationChannel(channel(ACTIVITY, Lang.pick(es, "Activity on your reports", "Actividad en tus reportes"), Lang.pick(es, "Confirmations and comments on reports you posted", "Confirmaciones y comentarios en tus reportes"), NotificationManager.IMPORTANCE_DEFAULT));
        nm.createNotificationChannel(channel(BRIEFING, Lang.pick(es, "Morning briefing", "Resumen matutino"), Lang.pick(es, "Your daily forecast summary", "Tu resumen diario del pronóstico"), NotificationManager.IMPORTANCE_DEFAULT));
        nm.createNotificationChannel(channel(ALERTS, Lang.pick(es, "Custom alerts", "Alertas personalizadas"), Lang.pick(es, "Your custom weather alerts and tests", "Tus alertas personalizadas y pruebas"), NotificationManager.IMPORTANCE_DEFAULT));
    }

    /** The channel for tests, which most people never need. */
    private static void ensureTestChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        boolean es = Lang.spanish(AlertsWorker.readConfig(context));
        if (nm != null) nm.createNotificationChannel(channel(TEST, Lang.pick(es, "Tests", "Pruebas"), Lang.pick(es, "Test messages from our server, never a warning", "Mensajes de prueba de nuestro servidor, nunca un aviso"), NotificationManager.IMPORTANCE_DEFAULT));
    }

    @RequiresApi(Build.VERSION_CODES.O)
    private static NotificationChannel channel(String id, String name, String description, int importance) {
        NotificationChannel c = new NotificationChannel(id, name, importance);
        c.setDescription(description);
        c.enableVibration(importance >= NotificationManager.IMPORTANCE_HIGH);
        c.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        return c;
    }

    /** Whether Android will show our notifications at all (permission granted and not switched off). */
    static boolean allowed(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    /** Shows a notification that opens the app; returns false when Android won't allow it. */
    static boolean show(Context context, int id, String channel, String title, String body) {
        return showWithIntent(context, id, channel, title, body, openApp(context, id));
    }

    /**
     * A warning: {@code page} is what a tap opens, or null for the app as it was left. {@code silent}: without a sound or a
     * buzz. {@code rank}: how grave it is (WidgetWarning.urgency). The gravest is told first, and Android puts the newest on
     * top, so without it the gravest would stand at the bottom.
     */
    static boolean warning(Context context, int id, String title, String body, String page, boolean silent, double rank) {
        return post(context, id, WARNINGS, title, body, page == null ? openApp(context, id) : openPage(context, id, page), silent, WarningRules.sortKey(rank));
    }

    /** The same without a sound or a buzz, whatever its channel does. */
    static boolean showSilently(Context context, int id, String channel, String title, String body) {
        return post(context, id, channel, title, body, openApp(context, id), true, null);
    }

    /** This version of the app since this start of the phone: Android takes the notifications down between two of them ({@link Shown}). */
    static String run(Context context) {
        long installed = 0;
        try {
            installed = context.getPackageManager().getPackageInfo(context.getPackageName(), 0).lastUpdateTime;
        } catch (PackageManager.NameNotFoundException | RuntimeException e) {
            // Then only a restart counts.
        }
        return installed + ":" + Settings.Global.getInt(context.getContentResolver(), Settings.Global.BOOT_COUNT, 0);
    }

    /** A notification that's still showing: what it says, and since when. */
    static final class Showing {
        final String title;
        final String body;
        final long since;

        Showing(String title, String body, long since) {
            this.title = title;
            this.body = body;
            this.since = since;
        }
    }

    /** The notifications of a channel that are still showing, by id. */
    static Map<Integer, Showing> showing(Context context, String channel) {
        Map<Integer, Showing> out = new HashMap<>();
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return out;
        for (StatusBarNotification n : nm.getActiveNotifications()) {
            // Each is in the group named after its channel.
            if (!channel.equals(n.getNotification().getGroup())) continue;
            Bundle says = n.getNotification().extras;
            out.put(n.getId(), new Showing(String.valueOf(says.getCharSequence(NotificationCompat.EXTRA_TITLE)), String.valueOf(says.getCharSequence(NotificationCompat.EXTRA_TEXT)), n.getPostTime()));
        }
        return out;
    }

    static void takeDown(Context context, int id) {
        NotificationManagerCompat.from(context).cancel(id);
    }

    private static PendingIntent openApp(Context context, int id) {
        Intent open = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (open == null) open = new Intent(context, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** A page of our server in the app (src/lib/native/app-links.ts goes there), any other in the browser. */
    private static PendingIntent openPage(Context context, int id, String page) {
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse(page));
        if (!page.startsWith(CanadaText.PAGE)) open.setClass(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Shows a notification with its own tap action. */
    static boolean showWithIntent(Context context, int id, String channel, String title, String body, PendingIntent tap) {
        return post(context, id, channel, title, body, tap, false, null);
    }

    private static boolean post(Context context, int id, String channel, String title, String body, PendingIntent tap, boolean silent, String sortKey) {
        ensureChannels(context);
        if (TEST.equals(channel)) ensureTestChannel(context);
        if (!allowed(context)) return false;

        boolean urgent = WARNINGS.equals(channel) || LIGHTNING.equals(channel) || STORMS.equals(channel);
        // Nothing phones: the Glyph lights breathe for a warning while the app is open (GlyphLights).
        if (!silent && WARNINGS.equals(channel)) GlyphLights.warningPosted(context, (title != null && LIFE_THREATENING.matcher(title).find()) || CanadaText.isRed(body));
        // One of these with a sound would end the alarm that's ringing.
        boolean quiet = silent || NightAlarm.quiet(context);
        if (!quiet) NightAlarm.giveWay();
        NotificationCompat.Builder b = new NotificationCompat.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_stat_stormcentral)
                .setColor(ICON_BLUE)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setContentIntent(tap)
                .setAutoCancel(true)
                .setOnlyAlertOnce(false)
                .setSilent(quiet)
                .setCategory(urgent ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(urgent ? NotificationCompat.PRIORITY_HIGH : NotificationCompat.PRIORITY_DEFAULT)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setGroup(channel)
                .setSortKey(sortKey);
        try {
            NotificationManagerCompat.from(context).notify(id, b.build());
            if (!quiet) NightAlarm.sounded();
            return true;
        } catch (SecurityException e) {
            return false;
        }
    }
}
