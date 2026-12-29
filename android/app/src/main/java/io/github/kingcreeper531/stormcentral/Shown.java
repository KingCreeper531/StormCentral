package io.github.kingcreeper531.stormcentral;

import java.util.Iterator;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Which warnings have their notification on the phone. Android takes an app's notifications down when the app is updated
 * and when the phone restarts, and a warning that was told isn't told again: without this one that still holds would be
 * gone. By event and place it's noted in which run of the phone and of the app's version the notification was last seen:
 * one seen in another run (Notifier.run) and missing now was taken down by Android, one seen in this run was swiped away.
 */
final class Shown {
    private Shown() {}

    /** Versions before 0.11.1 noted nothing: whatever they showed counts as seen in another run. {@code spots}: the spots of the notifications there were. */
    static JSONObject before(JSONObject told, JSONObject spots) throws JSONException {
        JSONObject shown = new JSONObject();
        for (Iterator<String> it = told.keys(); it.hasNext(); ) {
            String key = it.next();
            if (spots.has(key)) shown.put(key, "");
        }
        return shown;
    }

    static boolean takenByAndroid(JSONObject shown, String key, boolean there, String run) {
        return !there && shown.has(key) && !run.equals(shown.optString(key));
    }

    static void note(JSONObject shown, String key, boolean there, String run) throws JSONException {
        if (there) shown.put(key, run);
        else shown.remove(key);
    }
}
