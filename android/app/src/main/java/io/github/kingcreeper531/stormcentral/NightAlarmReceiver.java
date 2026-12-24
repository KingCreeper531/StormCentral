package io.github.kingcreeper531.stormcentral;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** The buttons and the clock of the alarm for tornado warnings ({@link NightAlarm}). Only this app reaches it. */
public final class NightAlarmReceiver extends BroadcastReceiver {

    /** "I'm awake" on the notification. */
    static final String AWAKE = "io.github.kingcreeper531.stormcentral.NIGHT_AWAKE";
    /** The notification is gone: swiped away, or taken down by Android after its time. */
    static final String AWAY = "io.github.kingcreeper531.stormcentral.NIGHT_AWAY";
    /** Time to look at it: whether it can be heard, or whether its time is up. */
    static final String LOOK = "io.github.kingcreeper531.stormcentral.NIGHT_LOOK";
    /** A test was asked for ten seconds ago. */
    static final String TEST = "io.github.kingcreeper531.stormcentral.NIGHT_TEST";

    @Override
    public void onReceive(Context context, Intent intent) {
        Context ctx = context.getApplicationContext();
        String action = String.valueOf(intent.getAction());
        PendingResult pending = goAsync();
        // It can have to wait for another check that is just ringing.
        new Thread(() -> {
            try {
                handle(ctx, action);
            } finally {
                pending.finish();
            }
        }).start();
    }

    static void handle(Context ctx, String action) {
        switch (action) {
            case AWAKE:
                NightAlarm.stop(ctx, "awake");
                break;
            case AWAY:
                NightAlarm.away(ctx);
                break;
            case LOOK:
                NightAlarm.look(ctx);
                break;
            case TEST:
                NightAlarm.ringTest(ctx);
                break;
            default:
        }
    }
}
