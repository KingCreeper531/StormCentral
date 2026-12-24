package io.github.kingcreeper531.stormcentral;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.AudioPlaybackConfiguration;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.service.notification.StatusBarNotification;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/**
 * "Wake me for tornado warnings": an alarm that rings until somebody presses "I'm awake", for the warnings
 * {@link NightRules} picks. Off until it's switched on, and only in trial builds.
 *
 * <p>It's a notification in a channel of its own that Android plays over and over at the alarm volume, also on silent and
 * in Do Not Disturb, and that opens {@link NightAlarmActivity} over the lock screen. No service: the regular check may
 * not start one while the app is closed. Android's player goes on when this app is gone.
 *
 * <p>Android plays one sound of an app per second and mutes the rest, and an update that's muted ends the sound that is
 * playing. So the alarm comes before the ordinary notifications, which make no sound while it rings
 * ({@link Notifier}), and every change to it waits for that second and rings anew.
 */
final class NightAlarm {

    /** Its sound can't be changed later: another one takes a channel with another name. */
    static final String CHANNEL = "sc_night_alarm";
    static final int ID = AlertsWorker.id("night-alarm");
    /** The test goes off this long after it was asked for. Android puts nothing off that is less than 10 s ahead. */
    static final long TEST_IN_MS = 9_500L;

    private static final String ON = "on";
    /** What it rings for ({@link NightRules}), since when and until when (epoch ms). */
    private static final String RINGING = "ringing";
    private static final String TEST = "test";
    private static final String SINCE = "since";
    private static final String UNTIL = "until";
    /** Why it last stopped: "awake", "ended" (the warning) or "time". */
    private static final String STOPPED = "stopped";
    /** The last test: when it was asked for, and when it rang. */
    private static final String TEST_AT = "test-at";
    private static final String TEST_RANG = "test-rang";

    /** Android wants a second between two sounds of an app, and can take a fifth of one to get to a notification. */
    private static final long BETWEEN_SOUNDS_MS = 1_500L;
    /** Two seconds on, one off. */
    static final long[] VIBRATION = {0, 700, 200, 700, 200, 700, 800};

    private static final Object LOCK = new Object();
    private static final long NEVER = -60_000L;
    /** When this app last made a sound, and when the alarm was last put up (time since the phone started). */
    private static volatile long soundAt = NEVER;
    private static volatile long postedAt = NEVER;

    private NightAlarm() {}

    /** In a file of its own, which a new phone doesn't take over: whether it can ring has to be looked at there. */
    static SharedPreferences state(Context ctx) {
        return ctx.getSharedPreferences(ctx.getPackageName() + ".night", Context.MODE_PRIVATE);
    }

    static boolean on(Context ctx) {
        return BuildConfig.FAST_WARNINGS && state(ctx).getBoolean(ON, false);
    }

    static void turn(Context ctx, boolean on) {
        state(ctx).edit().putBoolean(ON, on).commit();
        if (on) ensureChannel(ctx);
        else stop(ctx, "awake");
    }

    /** By its name, not its number: the numbers change from build to build, and a channel keeps what it was made with. */
    static Uri sound(Context ctx) {
        return Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + ctx.getPackageName() + "/raw/" + ctx.getResources().getResourceEntryName(R.raw.night_alarm));
    }

    static AudioAttributes asAlarm() {
        return new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
    }

    static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        boolean es = Lang.spanish(ctx);
        NotificationChannel c = new NotificationChannel(CHANNEL, NightRules.name(es), NotificationManager.IMPORTANCE_HIGH);
        c.setDescription(Lang.pick(es, "Rings at the alarm volume, also on silent", "Suena al volumen de las alarmas, también en silencio"));
        c.setSound(sound(ctx), asAlarm());
        c.enableVibration(true);
        c.setVibrationPattern(VIBRATION);
        c.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(c);
    }

    // ---- Ringing ----------------------------------------------------------------

    /**
     * Rings for those of a place's news that it's for. To be called before their ordinary notifications are shown.
     * {@code listed}: what else is on there, as far as it's known. {@code now}: by the clock the warnings are judged by.
     */
    static void tell(Context ctx, JSONObject cfg, String placeName, Collection<WarningRules.News> news, Collection<JSONObject> listed, JSONObject told, long now) {
        if (!on(ctx) || !Notifier.allowed(ctx)) return;
        try {
            long at = System.currentTimeMillis();
            List<JSONObject> items = new ArrayList<>();
            for (WarningRules.News n : news) {
                if (!NightRules.rings(n.props)) continue;
                boolean flood = NightRules.flood(listed, now) || NightRules.floodTold(told, n.place, now);
                items.add(NightRules.item(n, placeName, flood, Lang.spanish(cfg), now, at));
            }
            if (items.isEmpty()) return;
            synchronized (LOCK) {
                JSONArray before = ringing(ctx) && !testing(ctx) ? items(ctx) : new JSONArray();
                start(ctx, NightRules.add(before, items, at), false, at);
            }
            AlertsScheduler.whileRinging(ctx, false);
        } catch (JSONException | RuntimeException e) {
            // Whatever goes wrong with the alarm, the ordinary notifications still come.
        }
    }

    /** Rings anew from here on, for all of these. */
    private static void start(Context ctx, JSONArray items, boolean test, long at) {
        long until = test ? at + NightRules.TEST_RINGS_MS : NightRules.until(items, at);
        state(ctx).edit().putString(RINGING, items.toString()).putBoolean(TEST, test).putLong(SINCE, at).putLong(UNTIL, until).remove(STOPPED).commit();
        post(ctx);
        // For Android 7, which doesn't take it down by itself, and in case it was forgotten.
        wake(ctx, NightAlarmReceiver.END, until - at + 1_000);
    }

    /** What a check of a place says about the warnings it rings for: stops when none is left there. */
    static void checked(Context ctx, JSONObject cfg, String place, List<WarningRules.News> since, Collection<JSONObject> listed, long now, long changed) {
        synchronized (LOCK) {
            if (!ringing(ctx) || testing(ctx)) return;
            try {
                boolean es = Lang.spanish(cfg);
                long at = System.currentTimeMillis();
                JSONArray before = items(ctx);
                JSONArray left = NightRules.left(before, place, since, NightRules.flood(listed, now), es, now, at, changed);
                if (left.length() == 0) {
                    stop(ctx, "ended");
                } else if (!left.toString().equals(before.toString())) {
                    long until = Math.min(state(ctx).getLong(UNTIL, 0), NightRules.until(left, state(ctx).getLong(SINCE, at)));
                    state(ctx).edit().putString(RINGING, left.toString()).putLong(UNTIL, until).commit();
                    post(ctx);
                }
            } catch (JSONException | RuntimeException e) {
                // It goes on as it was.
            }
        }
    }

    /** Rings again if it should be ringing and nothing can be heard: another app's sound ends it. */
    static void again(Context ctx) {
        synchronized (LOCK) {
            if (ringing(ctx) && Boolean.FALSE.equals(playing(ctx))) post(ctx);
        }
    }

    static void stop(Context ctx, String why) {
        synchronized (LOCK) {
            boolean was = state(ctx).contains(RINGING);
            state(ctx).edit().remove(RINGING).remove(TEST).putString(STOPPED, was ? why : state(ctx).getString(STOPPED, why)).commit();
            NotificationManagerCompat.from(ctx).cancel(ID);
            postedAt = NEVER;
        }
    }

    /** The notification is gone, by a swipe or by Android at the end of its time. */
    static void away(Context ctx) {
        // One that was put up in the meantime isn't meant.
        synchronized (LOCK) {
            if (!showing(ctx)) stop(ctx, over(ctx) ? "time" : "awake");
        }
    }

    /** Unless it began anew since. */
    static void timeUp(Context ctx) {
        synchronized (LOCK) {
            if (over(ctx)) stop(ctx, "time");
        }
    }

    private static boolean over(Context ctx) {
        return System.currentTimeMillis() >= state(ctx).getLong(UNTIL, 0) - 500;
    }

    static String stopped(Context ctx) {
        return state(ctx).getString(STOPPED, "");
    }

    /** Whether it's ringing now, for a warning or as a test. */
    static boolean ringing(Context ctx) {
        SharedPreferences s = state(ctx);
        long at = System.currentTimeMillis();
        // Never longer than it may, also after somebody has set the clock back.
        if (!s.contains(RINGING) || at >= s.getLong(UNTIL, 0) || at < s.getLong(SINCE, 0) - 1_000) return false;
        return SystemClock.elapsedRealtime() - postedAt < 5_000 || showing(ctx);
    }

    static boolean testing(Context ctx) {
        return state(ctx).getBoolean(TEST, false);
    }

    /** What it rings for now, without what's over. */
    static JSONArray items(Context ctx) {
        try {
            return NightRules.on(new JSONArray(state(ctx).getString(RINGING, "[]")), System.currentTimeMillis());
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** Android takes notifications down when the phone restarts. */
    private static boolean showing(Context ctx) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) for (StatusBarNotification n : nm.getActiveNotifications()) if (n.getId() == ID) return true;
        return false;
    }

    /** Whether something plays as an alarm now. Null when there's no telling (Android 7). */
    static Boolean playing(Context ctx) {
        AudioManager audio = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        if (audio == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return null;
        for (AudioPlaybackConfiguration c : audio.getActivePlaybackConfigurations()) if (c.getAudioAttributes().getUsage() == AudioAttributes.USAGE_ALARM) return true;
        return false;
    }

    // ---- With the ordinary notifications ----------------------------------------

    /** Whether the ordinary notifications have to be quiet: the first sound among them would end the alarm. A test isn't worth that. */
    static boolean quiet(Context ctx) {
        return on(ctx) && ringing(ctx) && !testing(ctx) && NightCheck.heard(ctx);
    }

    /** Before an ordinary notification that makes a sound: right after an alarm nobody can hear, Android would mute it too. */
    static void giveWay() {
        waitSince(postedAt);
    }

    /** Notes that a notification of this app makes a sound now. */
    static void sounded() {
        soundAt = SystemClock.elapsedRealtime();
    }

    /** Waits until Android lets this app make another one. */
    private static void waitSince(long at) {
        long wait = at + BETWEEN_SOUNDS_MS - SystemClock.elapsedRealtime();
        if (wait > 0) SystemClock.sleep(Math.min(wait, BETWEEN_SOUNDS_MS));
    }

    // ---- The notification ---------------------------------------------------------

    private static void post(Context ctx) {
        ensureChannel(ctx);
        boolean es = Lang.spanish(ctx);
        boolean test = testing(ctx);
        long at = System.currentTimeMillis();
        List<NightRules.Part> parts = test ? new ArrayList<>() : NightRules.parts(items(ctx), at, es, WeatherWidgetData.use24Hour(ctx));
        String title = test ? NightRules.testTitle(es) : NightRules.title(parts);
        String text = test ? NightRules.testText(es) : NightRules.text(parts);
        PendingIntent screen = screen(ctx, NightAlarmActivity.SHOW);
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_stormcentral)
                .setColor(test ? NightAlarmActivity.TEST_COLOR : NightAlarmActivity.WARNING_COLOR)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setContentIntent(screen)
                .setFullScreenIntent(screen, true)
                .setDeleteIntent(broadcast(ctx, NightAlarmReceiver.AWAY))
                .addAction(0, NightRules.awake(es), broadcast(ctx, NightAlarmReceiver.AWAKE))
                .addAction(0, NightRules.open(es), screen(ctx, NightAlarmActivity.OPEN))
                .setOngoing(true)
                .setAutoCancel(false)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setGroup(CHANNEL)
                .setTimeoutAfter(Math.max(1, state(ctx).getLong(UNTIL, 0) - at));
        // Android 7 has no channels.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) b.setSound(sound(ctx), AudioManager.STREAM_ALARM).setVibrate(VIBRATION);
        Notification n = b.build();
        n.flags |= Notification.FLAG_INSISTENT;
        waitSince(soundAt);
        try {
            NotificationManagerCompat.from(ctx).notify(ID, n);
            sounded();
            postedAt = SystemClock.elapsedRealtime();
        } catch (SecurityException e) {
            // Switched off this moment.
        }
    }

    private static PendingIntent screen(Context ctx, String action) {
        Intent i = new Intent(ctx, NightAlarmActivity.class).setAction(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        return PendingIntent.getActivity(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent broadcast(Context ctx, String action) {
        return PendingIntent.getBroadcast(ctx, 0, new Intent(ctx, NightAlarmReceiver.class).setAction(action), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void wake(Context ctx, String action, long inMs) {
        AlarmManager alarms = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        // Needs no special right, and comes while the phone sleeps too.
        if (alarms != null) alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + inMs, broadcast(ctx, action));
    }

    // ---- The test -------------------------------------------------------------------

    /** Rings in ten seconds the way a warning would: with the app closed or the phone locked, from the background. */
    static void test(Context ctx) {
        ensureChannel(ctx);
        state(ctx).edit().putLong(TEST_AT, System.currentTimeMillis()).remove(TEST_RANG).commit();
        wake(ctx, NightAlarmReceiver.TEST, TEST_IN_MS);
    }

    /** The ten seconds are over. An alarm for a warning goes on instead. */
    static void ringTest(Context ctx) {
        synchronized (LOCK) {
            long at = System.currentTimeMillis();
            // Switched off meanwhile, or so late that nobody expects it any more.
            if (!on(ctx) || at - state(ctx).getLong(TEST_AT, 0) > NightRules.RINGS_MS || (ringing(ctx) && !testing(ctx))) return;
            start(ctx, new JSONArray(), true, at);
            // Not when the settings keep it quiet: the page says so then.
            if (NightCheck.heard(ctx)) state(ctx).edit().putLong(TEST_RANG, at).commit();
        }
    }

    // ---- For the page -----------------------------------------------------------------

    static JSONObject status(Context ctx) throws JSONException {
        SharedPreferences s = state(ctx);
        JSONObject r = new JSONObject().put("on", on(ctx)).put("problems", NightCheck.problems(ctx));
        if (s.contains(TEST_AT)) {
            JSONObject test = new JSONObject().put("at", s.getLong(TEST_AT, 0));
            if (s.contains(TEST_RANG)) test.put("rang", s.getLong(TEST_RANG, 0));
            r.put("test", test);
        }
        return r;
    }
}
