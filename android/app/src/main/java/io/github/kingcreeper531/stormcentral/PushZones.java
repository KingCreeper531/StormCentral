package io.github.kingcreeper531.stormcentral;

import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The counties and forecast zones of the watched places, for warnings that come without an outline. Asked of the
 * National Weather Service, as the regular check does it with the places: our server only knows map squares.
 */
final class PushZones {

    private static final long DAY = 24 * 3_600_000L;
    /** They're drawn anew a few times a year. */
    private static final long KEEP_MS = 30 * DAY;
    private static final Pattern ZONE = Pattern.compile("/zones/(county|forecast|fire)/([A-Z]{3}\\d{3})$");

    private PushZones() {}

    private static String key(AlertsWorker.Place p) {
        return String.format(Locale.US, "%.3f,%.3f", p.lat, p.lon);
    }

    /** Those of a place, as in {@link PushMessage#covers}, or null when they aren't known. */
    static Set<String> of(SharedPreferences state, AlertsWorker.Place p) {
        JSONObject known = PushState.json(state, PushState.ZONES).optJSONObject(key(p));
        JSONArray codes = known == null ? null : known.optJSONArray("codes");
        if (codes == null) return null;
        Set<String> out = new HashSet<>();
        for (int i = 0; i < codes.length(); i++) out.add(codes.optString(i));
        return out;
    }

    static boolean fresh(SharedPreferences state, List<AlertsWorker.Place> places, long now) {
        JSONObject all = PushState.json(state, PushState.ZONES);
        for (AlertsWorker.Place p : places) if (!fresh(all.optJSONObject(key(p)), now)) return false;
        return true;
    }

    private static boolean fresh(JSONObject known, long now) {
        if (known == null) return false;
        // None is right abroad. In case it was a mistake, that is asked again sooner.
        boolean none = known.optJSONArray("codes") == null || known.optJSONArray("codes").length() == 0;
        return Math.abs(now - known.optLong("at", 0)) < (none ? DAY : KEEP_MS);
    }

    /** Asks for those missing or old, and drops places no longer watched. False when one couldn't be had: the old ones stay then. */
    static boolean refresh(SharedPreferences state, List<AlertsWorker.Place> places, long now) throws JSONException {
        JSONObject all = PushState.json(state, PushState.ZONES);
        JSONObject next = new JSONObject();
        boolean complete = true;
        for (AlertsWorker.Place p : places) {
            JSONObject known = all.optJSONObject(key(p));
            if (!fresh(known, now)) {
                try {
                    known = new JSONObject().put("at", now).put("codes", ask(p));
                } catch (IOException | JSONException e) {
                    complete = false;
                }
            }
            if (known != null) next.put(key(p), known);
        }
        state.edit().putString(PushState.ZONES, next.toString()).putLong(PushState.ZONES_TRIED, now).commit();
        return complete;
    }

    private static JSONArray ask(AlertsWorker.Place p) throws IOException, JSONException {
        JSONArray found = new JSONObject(AlertsWorker.get("https://api.weather.gov/zones?include_geometry=false&point=" + key(p), "application/geo+json")).getJSONArray("features");
        JSONArray codes = new JSONArray();
        for (int i = 0; i < found.length(); i++) {
            Matcher m = ZONE.matcher(found.getJSONObject(i).optString("id"));
            if (m.find()) codes.put(("fire".equals(m.group(1)) ? PushMessage.FIRE : "") + m.group(2));
        }
        return codes;
    }
}
