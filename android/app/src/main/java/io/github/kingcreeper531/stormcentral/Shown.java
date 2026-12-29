package io.github.kingcreeper531.stormcentral;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Which warnings have their notification on the phone. Android takes an app's notifications down when the app is updated
 * and when the phone restarts, and a warning that was told isn't told again: without this one that still holds would be
 * gone. By event and spot (WarningRules.spotTold), as the notification itself, it's noted in which run of the phone and of the app's version the notification was last seen:
 * one seen in another run (Notifier.run) and missing now was taken down by Android, one seen in this run was swiped away.
 */
final class Shown {
    private Shown() {}

    /** Versions before 0.11.1 noted nothing: whatever they showed counts as seen in another run. {@code spots}: the spots of the notifications there were. */
    static JSONObject before(JSONObject told, JSONObject spots) throws JSONException {
        JSONObject shown = new JSONObject();
        for (Iterator<String> it = told.keys(); it.hasNext(); ) {
            String key = it.next();
            if (spots.has(key)) shown.put(bySpot(key, spots), "");
        }
        return shown;
    }

    /** The key of a notification from that of the place it was told for. */
    private static String bySpot(String key, JSONObject spots) {
        return key.substring(0, key.lastIndexOf('@') + 1) + spots.optString(key);
    }

    /** Only of those that were told and aren't forgotten. */
    static void forgetOthers(JSONObject shown, JSONObject spots) {
        Set<String> kept = new HashSet<>();
        for (Iterator<String> it = spots.keys(); it.hasNext(); ) kept.add(bySpot(it.next(), spots));
        List<String> gone = new ArrayList<>();
        for (Iterator<String> it = shown.keys(); it.hasNext(); ) {
            String key = it.next();
            if (!kept.contains(key)) gone.add(key);
        }
        for (String key : gone) shown.remove(key);
    }

    static boolean takenByAndroid(JSONObject shown, String key, boolean there, String run) {
        return !there && shown.has(key) && !run.equals(shown.optString(key));
    }

    static void note(JSONObject shown, String key, boolean there, String run) throws JSONException {
        if (there) shown.put(key, run);
        else shown.remove(key);
    }
}
