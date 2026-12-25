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
import android.provider.Settings;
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
 * in Do Not Disturb, and that opens {@link NightAlarmActivity} over the lock screen. Android's player goes on when this
 * app is gone. But the sound of any other notification, or a phone call, ends it. So a clock looks twice a minute whether
 * it can still be heard, also while the phone sleeps and without a network.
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
    private static final String RINGS = "rings";
    /** What it rings for ({@link NightRules}), or last did. Since when and until when, by the time since the phone started, and which start that was. */
    private static final String ITEMS = "items";
    private static final String TEST = "test";
    private static final String SINCE = "since";
    private static final String UNTIL = "until";
    private static final String BOOT = "boot";
    /** What {@link NightRules#due} keeps about the warnings. */
    private static final String KNOWN = "known";
    /** Why it last stopped: "awake", "ended" (the warning) or "time". */
    private static final String STOPPED = "stopped";
    /** The last test: when it was asked for, and when it rang. */
    private static final String TEST_AT = "test-at";
    private static final String TEST_RANG = "test-rang";

    /** For the background runner, which shares the file with the settings and reads only text: until when it rings (epoch ms). */
    private static final String FOR_THE_RUNNER = "night-until";

    /** How often it's looked at while it rings, where Android runs clocks on time, and where it may put them off by three quarters. */
    private static final long LOOK_MS = 30_000L;
    private static final long INEXACT_LOOK_MS = 60_000L;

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
        return possible() && state(ctx).getBoolean(ON, false);
    }

    /** Before Android 8 nobody can tell whether the alarm is heard, and Android doesn't end it by itself. */
    private static boolean possible() {
        return BuildConfig.FAST_WARNINGS && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O;
    }

    static void turn(Context ctx, boolean on) {
        if (on && !possible()) return;
        state(ctx).edit().putBoolean(ON, on).commit();
        if (on) {
            ensureChannel(ctx);
        } else {
            stop(ctx, "awake");
            forgetTest(ctx);
            state(ctx).edit().remove(KNOWN).commit();
        }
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
        boolean es = Lang.spanish(AlertsWorker.readConfig(ctx));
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
     * Rings for what {@link NightRules#due} finds at a place. To be called before the ordinary notifications are shown.
     * {@code listed}: everything the NWS lists there, or null when only our server's message is known, which says nothing
     * about flash flood warnings. {@code now}: by the clock the warnings are judged by.
     */
    static void tell(Context ctx, JSONObject cfg, String place, Collection<WarningRules.News> news, List<JSONObject> alerts, List<JSONObject> listed, JSONObject told, long now) {
        if (!on(ctx) || !Notifier.allowed(ctx)) return;
        try {
            synchronized (LOCK) {
                SharedPreferences s = state(ctx);
                String before = s.getString(KNOWN, "{}");
                JSONObject known = new JSONObject(before);
                NightRules.forget(known, now);
                // The phone restarted while it rang, which ends every sound. If the warning is still on, it rings again.
                if (s.getBoolean(RINGS, false) && !sameStart(ctx)) {
                    if (!s.getBoolean(TEST, false)) NightRules.again(known, saved(ctx), now);
                    s.edit().remove(RINGS).commit();
                }
                boolean flood = listed == null || NightRules.flood(listed, now);
                List<JSONObject> items = NightRules.due(known, news, alerts, told, place, NightRules.saved(cfg), flood, Lang.spanish(cfg), now, SystemClock.elapsedRealtime());
                if (items.isEmpty()) {
                    if (!known.toString().equals(before)) s.edit().putString(KNOWN, known.toString()).commit();
                    return;
                }
                long at = SystemClock.elapsedRealtime();
                JSONArray all = NightRules.add(ringing(ctx) && !testing(ctx) ? items(ctx) : new JSONArray(), items, at);
                s.edit().putString(ITEMS, all.toString()).putBoolean(TEST, false).commit();
                // One that was asked for a moment ago would only confuse now.
                forgetTest(ctx);
                start(ctx, NightRules.until(all, at) - at);
                // Noted afterwards: should the app end in between, it rings once more rather than never.
                s.edit().putString(KNOWN, known.toString()).commit();
            }
            AlertsScheduler.whileRinging(ctx, false);
            if (listed == null) AlertsScheduler.look(ctx);
        } catch (JSONException | RuntimeException e) {
            // Whatever goes wrong with the alarm, the ordinary notifications still come.
        }
    }

    /** Rings anew from here on. */
    private static void start(Context ctx, long forMs) {
        long at = SystemClock.elapsedRealtime();
        state(ctx).edit().putBoolean(RINGS, true).putLong(SINCE, at).putLong(UNTIL, at + forMs).putInt(BOOT, starts(ctx)).remove(STOPPED).commit();
        AlertsWorker.prefs(ctx).edit().putString(FOR_THE_RUNNER, String.valueOf(System.currentTimeMillis() + forMs)).apply();
        // Before the sound: should the app end in between, the clock rings.
        lookLater(ctx);
        post(ctx);
    }

    /** Whether a check has something to say to it: while it rings, and while its screen is still open afterwards. */
    static boolean asks(Context ctx) {
        return !testing(ctx) && (ringing(ctx) || (NightAlarmActivity.onScreen && sameStart(ctx) && saved(ctx).length() > 0 && !"ended".equals(stopped(ctx))));
    }

    /** What a check of a place says about the warnings it rings for, or did: it stops when none is left. */
    static void checked(Context ctx, JSONObject cfg, String placeId, List<JSONObject> all, JSONObject told, long now, long changed) {
        synchronized (LOCK) {
            if (!asks(ctx)) return;
            JSONObject place = null;
            for (JSONObject p : NightRules.saved(cfg)) if (placeId.equals(p.optString("id"))) place = p;
            if (place == null) return;
            try {
                SharedPreferences s = state(ctx);
                boolean rings = ringing(ctx);
                JSONArray before = rings ? items(ctx) : saved(ctx);
                String was = before.toString();
                JSONArray left = NightRules.left(before, place, all, told, Lang.spanish(cfg), now, SystemClock.elapsedRealtime(), changed);
                if (left.toString().equals(was)) return;
                JSONArray gone = NightRules.gone(new JSONArray(was), left);
                if (rings && gone.length() > 0) {
                    JSONObject known = new JSONObject(s.getString(KNOWN, "{}"));
                    NightRules.again(known, gone, now);
                    s.edit().putString(KNOWN, known.toString()).commit();
                }
                if (left.length() == 0) {
                    // Its text stays, for a screen that's open.
                    if (rings) stop(ctx, "ended");
                    else s.edit().putString(STOPPED, "ended").commit();
                } else {
                    s.edit().putString(ITEMS, left.toString()).commit();
                    // To be put up again is to ring anew.
                    if (!rings || NightRules.alike(left, new JSONArray(was))) return;
                    s.edit().putLong(UNTIL, Math.min(s.getLong(UNTIL, 0), NightRules.until(left, s.getLong(SINCE, 0)))).commit();
                    post(ctx);
                }
            } catch (JSONException | RuntimeException e) {
                // It goes on as it was.
            }
        }
    }

    /** Rings again if it should be ringing and nothing can be heard. */
    static void again(Context ctx) {
        synchronized (LOCK) {
            if (!ringing(ctx)) return;
            // One that was put up a moment ago can still be on its way.
            waitSince(postedAt);
            if (!showing(ctx) || (NightCheck.heard(ctx) && !playing(ctx))) post(ctx);
        }
    }

    /** The clock while it rings: ends it when its time is up, else sees to it that it's heard. */
    static void look(Context ctx) {
        synchronized (LOCK) {
            timeUp(ctx);
            if (!ringing(ctx)) return;
            lookLater(ctx);
            again(ctx);
        }
    }

    private static void lookLater(Context ctx) {
        AlarmManager alarms = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        // The trial build has the right to exact ones from Android 13 on. Before 12 nobody needs it.
        boolean exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms();
        long left = state(ctx).getLong(UNTIL, 0) - SystemClock.elapsedRealtime();
        wake(ctx, NightAlarmReceiver.LOOK, Math.min(exact ? LOOK_MS : INEXACT_LOOK_MS, Math.max(0, left)), exact);
    }

    /** Also when it isn't ringing as far as this app knows: nobody who pressed a button may be left with a sound. */
    static void stop(Context ctx, String why) {
        synchronized (LOCK) {
            SharedPreferences s = state(ctx);
            if (s.getBoolean(RINGS, false)) s.edit().remove(RINGS).putString(STOPPED, why).commit();
            AlertsWorker.prefs(ctx).edit().remove(FOR_THE_RUNNER).apply();
            NotificationManagerCompat.from(ctx).cancel(ID);
            forget(ctx, NightAlarmReceiver.LOOK);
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
        return state(ctx).getBoolean(RINGS, false) && sameStart(ctx) && SystemClock.elapsedRealtime() >= state(ctx).getLong(UNTIL, 0) - 500;
    }

    static String stopped(Context ctx) {
        return state(ctx).getString(STOPPED, "");
    }

    /** Whether it's ringing now, for a warning or as a test. */
    static boolean ringing(Context ctx) {
        SharedPreferences s = state(ctx);
        return s.getBoolean(RINGS, false) && sameStart(ctx) && SystemClock.elapsedRealtime() < s.getLong(UNTIL, 0);
    }

    private static int starts(Context ctx) {
        return Settings.Global.getInt(ctx.getContentResolver(), Settings.Global.BOOT_COUNT, 0);
    }

    /** Whether the phone hasn't restarted since it began to ring: its times are counted from there. */
    private static boolean sameStart(Context ctx) {
        SharedPreferences s = state(ctx);
        return s.getInt(BOOT, 0) == starts(ctx) && SystemClock.elapsedRealtime() >= s.getLong(SINCE, 0);
    }

    /** Whether it rings as a test, or last did. */
    static boolean testing(Context ctx) {
        return state(ctx).getBoolean(TEST, false);
    }

    /** What it rings for, or last did. */
    private static JSONArray saved(Context ctx) {
        try {
            return new JSONArray(state(ctx).getString(ITEMS, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    /** What it rings for now, without what's over. */
    private static JSONArray items(Context ctx) {
        return NightRules.on(saved(ctx), SystemClock.elapsedRealtime());
    }

    /** For its texts, also when it has stopped. */
    static List<NightRules.Part> parts(Context ctx, boolean es) {
        return NightRules.parts(ringing(ctx) ? items(ctx) : saved(ctx), System.currentTimeMillis(), es, WeatherWidgetData.use24Hour(ctx));
    }

    private static boolean showing(Context ctx) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) for (StatusBarNotification n : nm.getActiveNotifications()) if (n.getId() == ID) return true;
        return false;
    }

    /** Whether something plays as an alarm now. */
    static boolean playing(Context ctx) {
        AudioManager audio = (AudioManager) ctx.getSystemService(Context.AUDIO_SERVICE);
        if (audio == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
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
        boolean es = Lang.spanish(AlertsWorker.readConfig(ctx));
        boolean test = testing(ctx);
        List<NightRules.Part> parts = test ? new ArrayList<>() : parts(ctx, es);
        String title = test ? NightRules.testTitle(es) : NightRules.title(parts, es);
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
                .setTimeoutAfter(Math.max(1, state(ctx).getLong(UNTIL, 0) - SystemClock.elapsedRealtime()));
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

    /** Comes while the phone sleeps too. */
    private static void wake(Context ctx, String action, long inMs, boolean exact) {
        AlarmManager alarms = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        long at = SystemClock.elapsedRealtime() + inMs;
        try {
            if (exact) {
                alarms.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, broadcast(ctx, action));
                return;
            }
        } catch (SecurityException e) {
            // The right to exact ones was taken away this moment.
        }
        alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, broadcast(ctx, action));
    }

    private static void forget(Context ctx, String action) {
        AlarmManager alarms = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (alarms != null) alarms.cancel(broadcast(ctx, action));
    }

    // ---- The test -------------------------------------------------------------------

    /** Rings in ten seconds the way a warning would: with the app closed or the phone locked, from the background. */
    static void test(Context ctx) {
        if (!on(ctx)) return;
        ensureChannel(ctx);
        state(ctx).edit().putLong(TEST_AT, System.currentTimeMillis()).remove(TEST_RANG).commit();
        wake(ctx, NightAlarmReceiver.TEST, TEST_IN_MS, false);
    }

    private static void forgetTest(Context ctx) {
        state(ctx).edit().remove(TEST_AT).remove(TEST_RANG).commit();
        forget(ctx, NightAlarmReceiver.TEST);
    }

    /** The ten seconds are over. */
    static void ringTest(Context ctx) {
        synchronized (LOCK) {
            long now = System.currentTimeMillis();
            // Switched off or forgotten meanwhile, or so late that nobody expects it any more.
            if (!on(ctx) || now - state(ctx).getLong(TEST_AT, 0) > NightRules.RINGS_MS || (ringing(ctx) && !testing(ctx))) return;
            state(ctx).edit().putString(ITEMS, "[]").putBoolean(TEST, true).commit();
            start(ctx, NightRules.TEST_RINGS_MS);
            // Not when the settings keep it quiet: the page says so then.
            if (NightCheck.heard(ctx)) state(ctx).edit().putLong(TEST_RANG, now).commit();
        }
    }

    // ---- For the page -----------------------------------------------------------------

    static JSONObject status(Context ctx) throws JSONException {
        SharedPreferences s = state(ctx);
        // Where it can't be offered, or where the phone has a list of its own to be taken off.
        String phone = !possible() ? "old" : "samsung".equalsIgnoreCase(Build.MANUFACTURER) ? "samsung" : "";
        JSONObject r = new JSONObject().put("on", on(ctx)).put("problems", NightCheck.problems(ctx)).put("phone", phone);
        if (s.contains(TEST_AT)) {
            JSONObject test = new JSONObject().put("at", s.getLong(TEST_AT, 0));
            if (s.contains(TEST_RANG)) test.put("rang", s.getLong(TEST_RANG, 0));
            r.put("test", test);
        }
        return r;
    }
}
