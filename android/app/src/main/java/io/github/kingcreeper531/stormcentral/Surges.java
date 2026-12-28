package io.github.kingcreeper531.stormcentral;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.List;

/**
 * When a storm surge warning told about before is told again, with a sound: three feet or more above the highest that
 * already had one, or above nine feet for the first time, and not within six hours of the last. As
 * src/lib/alerting/surge-again.ts, which says why, and surge-again-checks.json holds both to the same answers: change them
 * together.
 *
 * <p>In {@code rang}, beside the floods ({@link Floods}): the most feet that had a sound ("h", 0 when none was said), and
 * when the last sound was ("t").
 */
final class Surges {
    private static final int RISE = 3;
    /** The weather service's highest step: "greater than 9 feet above ground". */
    private static final int DEADLY = 9;
    private static final long AGAIN_MS = 6 * 3_600_000L;

    private Surges() {}

    /** Whether it's news again. {@code known}: the names, with the place, that it was told under. */
    static boolean hasRisen(JSONObject rang, JSONObject props, List<String> known, long now) throws JSONException {
        int feet = Said.feet(props);
        if (feet == 0) return false;
        JSONObject last = null;
        for (String key : known) {
            JSONObject noted = rang.optJSONObject(key);
            if (noted != null && noted.has("h") && (last == null || noted.optLong("t") > last.optLong("t"))) last = noted;
        }
        if (last == null) {
            // Told before this was noted: from here on.
            rang.put(known.get(0), new JSONObject().put("h", feet).put("t", 0));
            return false;
        }
        int highest = last.optInt("h");
        return now - last.optLong("t") >= AGAIN_MS && ((highest > 0 && feet - highest >= RISE) || (feet > DEADLY && highest <= DEADLY));
    }

    /** Notes that this one was shown with a sound. */
    static void rang(JSONObject rang, WarningRules.News n, long now) throws JSONException {
        if (!WarningRules.surge(n.props)) return;
        String key = n.event + "@" + n.place;
        JSONObject before = rang.optJSONObject(key);
        rang.put(key, new JSONObject().put("h", Math.max(Said.feet(n.props), before == null ? 0 : before.optInt("h"))).put("t", now));
    }
}
