package io.github.kingcreeper531.stormcentral;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.List;

/**
 * When a flash flood warning told about before is told again, with a sound, though its tag stays the same: a dam or a levee
 * has failed since, or is about to. Once for each warning. As src/lib/alerting/dam-again.ts, which says why, and
 * dam-again-checks.json holds both to the same answers: change them together.
 *
 * <p>In {@code rang}, beside the floods ({@link Floods}) and the storm surges ({@link Surges}): whether one had failed by
 * then ("b", 0 or 1).
 */
final class Dams {
    private Dams() {}

    private static boolean is(JSONObject props) {
        return "Flash Flood Warning".equals(WarningRules.str(props, "event"));
    }

    private static boolean fails(JSONObject props) {
        return FloodCause.damFails(Said.floodLine(props));
    }

    /** Whether it's news again. {@code known}: the names, with the place, that it was told under. */
    static boolean since(JSONObject rang, JSONObject props, List<String> known) throws JSONException {
        if (!is(props)) return false;
        boolean noted = false, failed = false;
        for (String key : known) {
            JSONObject before = rang.optJSONObject(key);
            if (before == null || !before.has("b")) continue;
            noted = true;
            failed |= before.optInt("b") > 0;
        }
        if (noted) return !failed && fails(props);
        // Told before this was noted: from here on.
        rang.put(known.get(0), new JSONObject().put("b", fails(props) ? 1 : 0).put("t", 0));
        return false;
    }

    /** Notes that this one was shown. */
    static void rang(JSONObject rang, WarningRules.News n, long now) throws JSONException {
        if (!is(n.props)) return;
        String key = n.event + "@" + n.place;
        JSONObject before = rang.optJSONObject(key);
        rang.put(key, new JSONObject().put("b", fails(n.props) || (before != null && before.optInt("b") > 0) ? 1 : 0).put("t", now));
    }
}
