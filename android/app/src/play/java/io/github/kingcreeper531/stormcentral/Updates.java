package io.github.kingcreeper531.stormcentral;

import android.content.Context;

import androidx.work.WorkManager;

import com.getcapacitor.Plugin;

import java.io.File;

/** Google Play updates this version, so it has nothing that installs apps. The GitHub version has its own Updates.java. */
final class Updates {
    static final Class<? extends Plugin> PLUGIN = PlayStorePlugin.class;

    private Updates() {}

    /** Clears what the GitHub version left behind when this one was installed over it: its update check and a downloaded APK. */
    static void ensure(Context ctx) {
        WorkManager.getInstance(ctx).cancelUniqueWork("stormcentral-app-update");
        File[] old = new File(ctx.getCacheDir(), "updates").listFiles();
        if (old != null) for (File f : old) f.delete();
    }

    static void replaced(Context ctx) {
        ensure(ctx);
    }
}
