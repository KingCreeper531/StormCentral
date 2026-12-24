package io.github.kingcreeper531.stormcentral;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.List;

/**
 * Another site's page on top of the app (src/lib/native/outside.ts): a tab of the phone's own browser with its
 * address, in the app's colors, and Back returns to the story (Android's Custom Tabs). The page runs in the browser,
 * not in the app's web view, so it gets nothing of the app. Custom Tabs are ordinary intents with a few extras, so
 * this needs no library.
 */
@CapacitorPlugin(name = "OutsidePage")
public class OutsidePagePlugin extends Plugin {
    private static final String SERVICE = "android.support.customtabs.action.CustomTabsService";
    private static final String SESSION = "android.support.customtabs.extra.SESSION";
    private static final String TOOLBAR_COLOR = "android.support.customtabs.extra.TOOLBAR_COLOR";
    private static final String TITLE_VISIBILITY = "android.support.customtabs.extra.TITLE_VISIBILITY";
    private static final String COLOR_SCHEME = "androidx.browser.customtabs.extra.COLOR_SCHEME";

    /** Rejects when the address isn't https or no browser can do it: the page then opens the link as before. */
    @PluginMethod
    public void open(PluginCall call) {
        Uri uri = Uri.parse(call.getString("url", ""));
        if (!"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getHost().isEmpty()) {
            call.reject("Not an https address");
            return;
        }
        String browser = browser(getContext().getPackageManager());
        if (browser == null) {
            call.reject("No browser with in-app tabs");
            return;
        }
        // Named, or another app that claims the site's links would open instead.
        Intent intent = new Intent(Intent.ACTION_VIEW, uri).setPackage(browser);
        // An empty session is what makes it a tab on top of the app and not one in the browser.
        Bundle extras = new Bundle();
        extras.putBinder(SESSION, null);
        intent.putExtras(extras);
        intent.putExtra(TITLE_VISIBILITY, 1);
        intent.putExtra(COLOR_SCHEME, Boolean.TRUE.equals(call.getBoolean("dark", true)) ? 2 : 1);
        String bar = call.getString("bar", "");
        if (bar != null && bar.matches("#[0-9a-fA-F]{6}")) intent.putExtra(TOOLBAR_COLOR, Color.parseColor(bar));
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException | SecurityException e) {
            call.reject("The browser didn't open", e);
        }
    }

    /** The person's own browser when it has Custom Tabs, else another one that does, or null. (Both lookups need <queries> in the manifest.) */
    private static String browser(PackageManager pm) {
        ResolveInfo own = pm.resolveActivity(
                new Intent(Intent.ACTION_VIEW, Uri.fromParts("https", "", null)).addCategory(Intent.CATEGORY_BROWSABLE),
                PackageManager.MATCH_DEFAULT_ONLY);
        String preferred = own == null ? null : own.activityInfo.packageName;
        List<ResolveInfo> services = pm.queryIntentServices(new Intent(SERVICE), 0);
        String first = null;
        for (ResolveInfo service : services) {
            String name = service.serviceInfo.packageName;
            if (name.equals(preferred)) return name;
            if (first == null) first = name;
        }
        return first;
    }
}
