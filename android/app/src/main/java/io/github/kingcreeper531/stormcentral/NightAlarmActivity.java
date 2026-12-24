package io.github.kingcreeper531.stormcentral;

import android.app.Activity;
import android.app.KeyguardManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * What the alarm for tornado warnings ({@link NightAlarm}) shows over the lock screen: the warning, the place, until when,
 * what to do, "I'm awake", and a way into the app. For somebody half asleep: few words, large, one big button.
 *
 * <p>Android plays the sound, but another app's sound or a look at the notifications ends that. So while this is on the
 * screen it listens whether an alarm can be heard, and plays the sound itself when there's none. It also vibrates, which
 * Android leaves out on silent.
 */
public final class NightAlarmActivity extends Activity {

    static final String SHOW = "io.github.kingcreeper531.stormcentral.NIGHT_SHOW";
    /** Also stops it. */
    static final String OPEN = "io.github.kingcreeper531.stormcentral.NIGHT_OPEN";

    static final int WARNING_COLOR = 0xFF8C1414;
    /** Nothing like a warning's. */
    static final int TEST_COLOR = 0xFF1F4E79;

    private static final long LOOK_MS = 1_000L;
    /** So many looks without a sound before it plays the sound itself: Android's own takes a moment to start. */
    private static final int SILENT_LOOKS = 3;
    /** "Close" comes where "I'm awake" was. It waits this long before it does something. */
    private static final long PAUSE_MS = 1_000L;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable look = this::look;
    private boolean es;
    private boolean test;
    /** Stopped, by a button, by itself or because the warning is over. What it said stays until it's closed. */
    private boolean done;
    private long doneAt;
    /** Waiting for the phone to be unlocked, to open the app. */
    private boolean opening;
    private String shown;
    private int silent;
    private MediaPlayer player;
    private boolean vibrating;

    private LinearLayout root;
    private ScrollView scroll;
    private LinearLayout texts;
    private LinearLayout buttons;
    private TextView note;
    private Button awake;
    private Button open;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        es = Lang.spanish(this);
        build();
        take(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        take(intent);
    }

    private void take(Intent intent) {
        if (intent != null && OPEN.equals(intent.getAction())) open();
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (NightAlarm.ringing(this) || opening) look();
        else finish();
    }

    @Override
    protected void onStop() {
        super.onStop();
        handler.removeCallbacks(look);
        boolean own = player != null;
        quiet();
        if (isChangingConfigurations() || opening) return;
        if (done) {
            // In the morning, last night's warning is gone.
            finish();
        } else if (own) {
            // Without this on the screen, only Android's own sound can go on.
            Context ctx = getApplicationContext();
            new Thread(() -> {
                // Until Android has noticed that this one is gone.
                SystemClock.sleep(LOOK_MS);
                NightAlarm.again(ctx);
            }).start();
        }
    }

    /** Every second: whether it still rings, what for, and whether it can be heard. */
    private void look() {
        handler.removeCallbacks(look);
        if (NightAlarm.ringing(this)) {
            show();
            vibrate();
            listen();
        } else if (!done) {
            stopped();
        }
        handler.postDelayed(look, LOOK_MS);
    }

    // ---- Sound ------------------------------------------------------------------

    private void listen() {
        if (player != null || !Boolean.FALSE.equals(NightAlarm.playing(this)) || !NightCheck.heard(this)) {
            silent = 0;
        } else if (++silent >= SILENT_LOOKS) {
            silent = 0;
            Uri own = NightAlarm.sound(this);
            NotificationChannel channel = channel();
            Uri chosen = channel == null ? null : channel.getSound();
            if (chosen == null || !play(chosen)) play(own);
        }
    }

    private boolean play(Uri sound) {
        MediaPlayer p = new MediaPlayer();
        try {
            p.setAudioAttributes(NightAlarm.asAlarm());
            p.setDataSource(this, sound);
            p.setLooping(true);
            p.setOnErrorListener((broken, what, extra) -> {
                silence();
                return true;
            });
            p.prepare();
            p.start();
            player = p;
            return true;
        } catch (IOException | RuntimeException e) {
            p.release();
            return false;
        }
    }

    private void silence() {
        if (player != null) player.release();
        player = null;
    }

    private NotificationChannel channel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return null;
        NotificationManager nm = getSystemService(NotificationManager.class);
        return nm == null ? null : nm.getNotificationChannel(NightAlarm.CHANNEL);
    }

    @SuppressWarnings("deprecation")
    private void vibrate() {
        Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        NotificationChannel channel = channel();
        if (vibrating || v == null || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && channel != null && !channel.shouldVibrate())) return;
        vibrating = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) v.vibrate(VibrationEffect.createWaveform(NightAlarm.VIBRATION, 0), NightAlarm.asAlarm());
        else v.vibrate(NightAlarm.VIBRATION, 0, NightAlarm.asAlarm());
    }

    private void quiet() {
        silence();
        Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        if (vibrating && v != null) v.cancel();
        vibrating = false;
    }

    // ---- The buttons --------------------------------------------------------------

    /** "I'm awake", and "Close" once it's quiet. */
    private void press() {
        if (done) {
            // Not the second of two quick taps, or one that was meant for an alarm that has just stopped.
            if (SystemClock.elapsedRealtime() - doneAt > PAUSE_MS) finish();
            return;
        }
        NightAlarm.stop(this, "awake");
        stopped();
    }

    private void open() {
        // Opened by the notification's button: the text is there while the phone asks to be unlocked.
        if (NightAlarm.ringing(this)) show();
        NightAlarm.stop(this, "awake");
        stopped();
        KeyguardManager lock = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && lock != null && lock.isKeyguardLocked()) {
            opening = true;
            lock.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override
                public void onDismissSucceeded() {
                    launch();
                }

                @Override
                public void onDismissCancelled() {
                    opening = false;
                }

                @Override
                public void onDismissError() {
                    launch();
                }
            });
        } else {
            launch();
        }
    }

    private void launch() {
        Intent app = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (app == null) app = new Intent(this, MainActivity.class);
        startActivity(app.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        finish();
    }

    // ---- What it shows --------------------------------------------------------------

    private void show() {
        test = NightAlarm.testing(this);
        long at = System.currentTimeMillis();
        List<NightRules.Part> parts = test ? new ArrayList<>() : NightRules.parts(NightAlarm.items(this), at, es, WeatherWidgetData.use24Hour(this));
        String now = test ? NightRules.testTitle(es) : NightRules.title(parts) + "\n" + NightRules.text(parts);
        if (now.equals(shown) && !done) return;
        shown = now;
        done = false;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        color(test ? TEST_COLOR : WARNING_COLOR);
        // Read out by a screen reader when it opens.
        setTitle(now);
        texts.removeAllViews();
        texts.addView(text("Storm Central", 16, false));
        if (test) {
            texts.addView(heading(NightRules.testTitle(es)), below(12));
            texts.addView(text(NightRules.testText(es), 22, false), below(12));
        }
        for (NightRules.Part p : parts) {
            for (int i = 0; i < p.warnings.size(); i++) {
                texts.addView(heading(p.warnings.get(i)), below(texts.getChildCount() == 1 ? 12 : 20));
                texts.addView(text(p.place, 26, true), below(4));
                if (!p.details.get(i).isEmpty()) texts.addView(text(p.details.get(i), 22, false), below(4));
            }
            TextView advice = text(p.advice, 22, true);
            advice.setPadding(dp(16), dp(14), dp(16), dp(14));
            advice.setBackground(rounded(0x33000000, 0));
            texts.addView(advice, below(16));
        }
        note.setVisibility(View.GONE);
        awake.setText(NightRules.awake(es));
    }

    /** It's quiet now. The text stays, with what ended the sound where nobody pressed anything. */
    private void stopped() {
        done = true;
        doneAt = SystemClock.elapsedRealtime();
        quiet();
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        String why = NightRules.stopped(NightAlarm.stopped(this), test, es);
        note.setText(why);
        note.setVisibility(why.isEmpty() ? View.GONE : View.VISIBLE);
        awake.setText(NightRules.close(es));
    }

    @SuppressWarnings("deprecation")
    private void color(int background) {
        root.setBackgroundColor(background);
        awake.setTextColor(background);
        // Android 15 draws no bars of its own any more, and the root's colour is behind them.
        getWindow().setStatusBarColor(background);
        getWindow().setNavigationBarColor(background);
    }

    private void build() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setFitsSystemWindows(true);

        texts = new LinearLayout(this);
        texts.setOrientation(LinearLayout.VERTICAL);
        texts.setPadding(dp(24), dp(24), dp(24), dp(16));
        scroll = new ScrollView(this);
        scroll.addView(texts);
        root.addView(scroll);

        buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.VERTICAL);
        buttons.setGravity(Gravity.BOTTOM);
        buttons.setPadding(dp(24), dp(8), dp(24), dp(24));
        note = text("", 18, false);
        buttons.addView(note);
        awake = button(NightRules.awake(es), 28);
        awake.setBackground(rounded(Color.WHITE, 0));
        awake.setOnClickListener(v -> press());
        buttons.addView(awake, below(12));
        open = button(NightRules.open(es), 20);
        open.setTextColor(Color.WHITE);
        open.setBackground(rounded(Color.TRANSPARENT, Color.WHITE));
        open.setOnClickListener(v -> open());
        buttons.addView(open, below(12));
        root.addView(buttons);
        arrange(getResources().getConfiguration());
        setContentView(root);
    }

    /** The buttons under the text, or beside it on a phone that lies sideways: what to do has to be on the screen. */
    private void arrange(Configuration c) {
        boolean sideways = c.screenWidthDp > c.screenHeightDp && c.screenHeightDp < 600;
        boolean small = c.screenHeightDp < 700;
        root.setOrientation(sideways ? LinearLayout.HORIZONTAL : LinearLayout.VERTICAL);
        scroll.setLayoutParams(sideways ? new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 3) : new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        buttons.setLayoutParams(sideways ? new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 2) : new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        awake.setMinHeight(dp(sideways ? 140 : small ? 84 : 104));
        open.setMinHeight(dp(small ? 56 : 64));
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        arrange(c);
    }

    private TextView heading(String words) {
        TextView v = text(words, 34, true);
        // Large already: at twice the size "Emergencia" wouldn't fit on a line.
        float scale = Math.min(getResources().getConfiguration().fontScale, 1.3f);
        v.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 34 * scale);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) v.setAccessibilityHeading(true);
        return v;
    }

    private TextView text(String words, int size, boolean bold) {
        TextView v = new TextView(this);
        v.setText(words);
        v.setTextColor(Color.WHITE);
        v.setTextSize(TypedValue.COMPLEX_UNIT_SP, size);
        if (bold) v.setTypeface(Typeface.DEFAULT_BOLD);
        return v;
    }

    private Button button(String words, int size) {
        Button b = new Button(this);
        b.setText(words);
        b.setAllCaps(false);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, size);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        b.setGravity(Gravity.CENTER);
        b.setPadding(dp(16), dp(8), dp(16), dp(8));
        return b;
    }

    private GradientDrawable rounded(int fill, int line) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(fill);
        d.setCornerRadius(dp(16));
        if (line != 0) d.setStroke(dp(2), line);
        return d;
    }

    private LinearLayout.LayoutParams below(int gap) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(gap);
        return p;
    }

    private int dp(int size) {
        return Math.round(size * getResources().getDisplayMetrics().density);
    }
}
