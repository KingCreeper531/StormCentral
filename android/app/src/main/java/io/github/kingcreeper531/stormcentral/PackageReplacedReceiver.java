package io.github.kingcreeper531.stormcentral;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Runs after Storm Central is updated (MY_PACKAGE_REPLACED, sent only by the
 * system to the updated app): keeps the background checks scheduled, and
 * lets the version's own Updates finish.
 */
public class PackageReplacedReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) return;
        AlertsScheduler.ensure(ctx);
        AlertsScheduler.scheduleBriefing(ctx, true);
        Updates.replaced(ctx);
    }
}
