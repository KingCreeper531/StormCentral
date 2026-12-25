package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

/**
 * Which of the storms on their way a place is told of, and which was told already (lib/alerting/extras.ts). Nothing of
 * Android in here, so it's tested without a phone.
 */
final class StormRules {

    private StormRules() {}

    /** The same storm isn't announced twice for a place within this long. */
    private static final long REPEAT_MS = 90 * 60_000L;
    private static final int TORNADO_SIGNATURE = 10;

    /** How dangerous the radar makes a storm look (stormDanger in lib/alerting/extras.ts). */
    static int danger(JSONObject s) {
        return WarningRules.str(s, "tvs").isEmpty() ? s.optInt("level", 0) : TORNADO_SIGNATURE;
    }

    /** When a storm or lightning was announced: [time, how dangerous it looked, where], or only the time from versions before that was kept. */
    static long seenAt(JSONObject seen, String key) {
        JSONArray v = seen.optJSONArray(key);
        return v != null ? v.optLong(0, 0) : seen.optLong(key, 0);
    }

    /** A storm's name, and those other radars give it: which one stands for it can change from look to look. */
    private static List<String> names(JSONObject s) {
        List<String> names = new ArrayList<>();
        names.add(WarningRules.str(s, "id"));
        JSONArray also = s.optJSONArray("also");
        for (int i = 0; also != null && i < also.length(); i++) names.add(also.optString(i));
        return names;
    }

    /** How dangerous a storm looked when it was announced, -1 when it wasn't. */
    private static int told(JSONObject seen, String placeId, double lat, double lon, JSONObject s, long now) {
        int told = -1;
        for (String name : names(s)) {
            told = Math.max(told, told(seen, placeId, lat, lon, ":" + name, danger(s), now, REPEAT_MS));
        }
        return told;
    }

    static void tell(JSONObject seen, String placeId, String spot, JSONObject s, long now) throws JSONException {
        for (String name : names(s)) seen.put(placeId + ":" + name, note(now, danger(s), spot));
    }

    static JSONArray note(long now, int danger, String spot) {
        return new JSONArray().put(now).put(danger).put(spot);
    }

    /** Ten miles from where it was told, somebody may be in another storm. */
    private static final double AWAY_KM = 16;
    /** Then it's told again after a quarter of an hour: not at every check on a drive along with one. A minute less, since the checks come about that far apart. */
    private static final long AWAY_MS = 14 * 60_000L;
    /** A note from later than this was made by a clock that was ahead. It would keep a place silent until then. */
    private static final long AHEAD_MS = 5 * 60_000L;

    /**
     * What a place was told of lightning ({@code what} "") or a storm (":storm") in the last {@code forMs}, itself or where
     * it is under another id: a place that was just saved isn't told again. Of lightning its own counts for a quarter of an
     * hour ten miles on; another storm has a name of its own (toldOf in lib/alerting/watch.ts). How dangerous it looked, {@code unknown} where that wasn't kept, or -1.
     */
    static int told(JSONObject notes, String place, double lat, double lon, String what, int unknown, long now, long forMs) {
        int told = -1;
        for (Iterator<String> it = notes.keys(); it.hasNext(); ) {
            String key = it.next();
            long ago = now - seenAt(notes, key);
            if (ago >= forMs || ago < -AHEAD_MS) continue;
            JSONArray v = notes.optJSONArray(key);
            String spot = v == null ? "" : v.optString(2);
            boolean counts = key.equals(place + what)
                    ? !what.isEmpty() || spot.isEmpty() || ago < AWAY_MS || WarningRules.kmFrom(spot, lat, lon) <= AWAY_KM
                    : key.endsWith(what) && !spot.isEmpty() && WarningRules.isAt(spot, lat, lon);
            if (counts) told = Math.max(told, v != null ? v.optInt(1, 0) : unknown);
        }
        return told;
    }

    /**
     * The storm to tell a place about: of the soonest and those more dangerous than what was announced, the most
     * dangerous, of equal ones the first to come (stormToAnnounce in lib/alerting/extras.ts).
     */
    static JSONObject toAnnounce(JSONArray storms, JSONObject seen, String placeId, double lat, double lon, long now) {
        int most = -1;
        for (int i = 0; storms != null && i < storms.length(); i++) {
            JSONObject s = storms.optJSONObject(i);
            if (s != null) most = Math.max(most, told(seen, placeId, lat, lon, s, now));
        }
        JSONObject worst = null;
        for (int i = 0; storms != null && i < storms.length(); i++) {
            JSONObject s = storms.optJSONObject(i);
            if (s == null) continue;
            int told = told(seen, placeId, lat, lon, s, now);
            boolean news = told >= 0 ? told < TORNADO_SIGNATURE && danger(s) >= TORNADO_SIGNATURE : i == 0 || danger(s) > most;
            if (news && (worst == null || danger(s) > danger(worst))) worst = s;
        }
        return worst;
    }

    /** The soonest storm, when it isn't the one that is told and wasn't told yet: it's named beside it. Null else. */
    static JSONObject toldFirst(JSONArray storms, JSONObject told, JSONObject seen, String placeId, double lat, double lon, long now) {
        JSONObject s = storms.optJSONObject(0);
        return s != null && s != told && told(seen, placeId, lat, lon, s, now) < 0 ? s : null;
    }
}
