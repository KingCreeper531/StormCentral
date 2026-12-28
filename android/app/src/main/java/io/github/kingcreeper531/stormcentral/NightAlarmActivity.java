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

    /** Whether somebody has it before them, or could. What it says is kept up to date then, also after "I'm awake". */
    static volatile boolean onScreen;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable look = this::look;
    private boolean es;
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
    /** What ended the sound. Above everything else, and read out by a screen reader when it appears. */
    private TextView note;
    private LinearLayout warnings;
    private LinearLayout buttons;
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
        es = Lang.spanish(AlertsWorker.readConfig(this));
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
        onScreen = true;
        if (NightAlarm.ringing(this) || opening) {
            look();
        } else {
            // An old notification. Whatever it plays ends with it.
            NightAlarm.stop(this, "time");
            finish();
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        onScreen = false;
        handler.removeCallbacks(look);
        quiet();
        if (isChangingConfigurations() || opening) return;
        if (done) {
            // In the morning, last night's warning is gone.
            finish();
        } else {
            // Without this on the screen, only Android's own sound can go on, and it may have ended.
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
            done = false;
            vibrate();
            listen();
        } else if (!done) {
            // Android takes the notification down at the same moment, and may not have said so yet.
            NightAlarm.timeUp(this);
            done = true;
            doneAt = SystemClock.elapsedRealtime();
            quiet();
        }
        show();
        handler.postDelayed(look, LOOK_MS);
    }

    // ---- Sound ------------------------------------------------------------------

    private void listen() {
        if (player != null || NightAlarm.playing(this) || !NightCheck.heard(this)) {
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
            if (SystemClock.elapsedRealtime() - doneAt <= PAUSE_MS) return;
            NightAlarm.stop(this, "awake");
            finish();
            return;
        }
        NightAlarm.stop(this, "awake");
        look();
    }

    private void open() {
        // Opened by the notification's button: the text is there while the phone asks to be unlocked.
        NightAlarm.stop(this, "awake");
        look();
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
        boolean test = NightAlarm.testing(this);
        List<NightRules.Part> parts = test ? new ArrayList<>() : NightAlarm.parts(this, es);
        String why = done ? NightAlarm.stopped(this) : "";
        String says = test ? NightRules.testTitle(es) : NightRules.title(parts, es) + "\n" + NightRules.text(parts);
        String now = says + "\n" + why + done;
        if (now.equals(shown)) return;
        shown = now;
        if (done) getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        color(test ? TEST_COLOR : WARNING_COLOR);
        // Read out by a screen reader when it opens.
        setTitle(says);
        warnings.removeAllViews();
        if (test) {
            warnings.addView(heading(NightRules.testTitle(es), 34));
            warnings.addView(text(NightRules.testText(es), 22, false), below(12));
        }
        int several = 0;
        for (NightRules.Part p : parts) several += p.warnings.size();
        // The name, the place and what's known about it: smaller for several, or on a small phone. What to do never is.
        int[] size = several > 1 ? new int[] {26, 20, 18} : getResources().getConfiguration().screenHeightDp < 700 ? new int[] {30, 22, 20} : new int[] {34, 26, 22};
        for (NightRules.Part p : parts) {
            for (int i = 0; i < p.warnings.size(); i++) {
                warnings.addView(heading(p.warnings.get(i), size[0]), below(warnings.getChildCount() == 0 ? 0 : 20));
                warnings.addView(text(p.place, size[1], true), below(size[0] / 10));
                if (!p.details.get(i).isEmpty()) warnings.addView(text(p.details.get(i), size[2], false), below(size[0] / 10));
                // Right under the worst one there, so that it's on the screen whatever else follows. Not once it's over.
                if (i == 0 && !"ended".equals(why)) warnings.addView(advice(p.advice), below(size[0] / 2 - 4));
            }
        }
        String sentence = done ? NightRules.stopped(why, test, es) : "";
        note.setVisibility(sentence.isEmpty() ? View.GONE : View.VISIBLE);
        if (!sentence.contentEquals(note.getText())) {
            note.setText(sentence);
            scroll.scrollTo(0, 0);
        }
        awake.setText(done ? NightRules.close(es) : NightRules.awake(es));
    }

    private TextView advice(String words) {
        TextView v = text(words, 22, true);
        v.setPadding(dp(16), dp(12), dp(16), dp(12));
        v.setBackground(rounded(0x33000000, 0));
        return v;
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
        texts.setPadding(dp(24), dp(16), dp(24), dp(16));
        texts.addView(text("Storm Central", 16, false));
        note = text("", 20, true);
        note.setVisibility(View.GONE);
        note.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        texts.addView(note, below(12));
        warnings = new LinearLayout(this);
        warnings.setOrientation(LinearLayout.VERTICAL);
        texts.addView(warnings, below(12));
        scroll = new ScrollView(this);
        scroll.addView(texts);
        root.addView(scroll);

        buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.VERTICAL);
        buttons.setGravity(Gravity.BOTTOM);
        buttons.setPadding(dp(24), dp(8), dp(24), dp(24));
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

    private TextView heading(String words, int size) {
        TextView v = text(words, size, true);
        // Large already: at twice the size "Emergencia" wouldn't fit on a line.
        float scale = Math.min(getResources().getConfiguration().fontScale, 1.3f);
        v.setTextSize(TypedValue.COMPLEX_UNIT_DIP, size * scale);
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
