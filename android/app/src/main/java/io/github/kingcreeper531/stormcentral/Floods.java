package io.github.kingcreeper531.stormcentral;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.Iterator;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Which flood warnings are shown without a sound: while another one that rang is still on at the place, and this one is no
 * worse. With one when it's worse, when it's the first whose outline has the place in it, and major flooding
 * always, but for a second gauge of the same river within the hour, and where a
 * dam or a levee fails. As src/lib/alerting/quiet-floods.ts, which says why, and quiet-floods-checks.json holds both to the same
 * answers: change them together.
 *
 * {@code rang}: the floods that were shown with a sound, by event and place: how bad each was then and is now, whichever
 * is less ("l"), its river ("r"), whether it has an outline ("o"), when it made its sound ("t"), and when a list or a message last had it ("s"; 0: the
 * last list lacks it). Our server's messages come without a list, and then the phone goes by that.
 */
final class Floods {
    /** The phone looks every 15 minutes, or a little less often asleep. A flood not seen for this long may be over. */
    private static final long SEEN_MS = 60 * 60_000L;

    /** So long after a river rang as major, another gauge of it that gets there makes no sound. */
    private static final long HOUR_MS = 60 * 60_000L;

    /** A flood unlike the others that are on: a dam or a levee that fails, or one the bulletin itself calls deadly. Only its WHAT line counts: places "below the dam" are in many. */
    private static final Pattern GRAVE = Pattern.compile("(?i)\\* WHAT\\.\\.\\.[^*]*?\\b(?:dams?|levees?|dikes?|breach\\w*|fail(?:s|ed|ing|ures?)?|catastrophic|emergency|life[- ]threatening|particularly dangerous)\\b");

    private Floods() {}

    static boolean is(JSONObject props) {
        return "Flood Warning".equals(WarningRules.str(props, "event")) && !CanadaText.is(props);
    }

    private static String river(JSONObject props) {
        String[] river = Rivers.river(props);
        return river == null ? "" : river[0];
    }

    /** Brings the floods that rang up to date. {@code whole}: everything that is listed for the place, so what is missing is off. */
    static void seen(JSONObject rang, JSONObject told, List<JSONObject> listed, boolean whole, String place, long now) throws JSONException {
        if (whole) {
            for (Iterator<String> it = rang.keys(); it.hasNext(); ) {
                String key = it.next();
                if (key.endsWith("@" + place)) rang.getJSONObject(key).put("s", 0);
            }
        }
        for (JSONObject props : listed) {
            if (!is(props)) continue;
            JSONObject flood = rang.optJSONObject(WarningRules.namesOf(props, told, place).get(0) + "@" + place);
            if (flood != null) put(flood, props, Math.min(flood.optInt("l", 0), WarningRules.floodLevel(props)), WarningRules.inEffect(props, now) ? now : 0);
        }
    }

    private static void put(JSONObject flood, JSONObject props, int level, long now) throws JSONException {
        flood.put("l", level).put("r", river(props)).put("o", props.has(NightRules.AREA)).put("s", now);
    }

    /** After {@link #seen}. */
    static boolean isQuiet(JSONObject rang, JSONObject told, WarningRules.News n, long now) {
        String text = WarningRules.str(n.props, "description");
        if (!is(n.props) || GRAVE.matcher(text).find()) return false;
        String river = river(n.props);
        int level = WarningRules.floodLevel(n.props);
        boolean any = false;
        boolean outlined = false;
        boolean asBad = false;
        boolean same = false;
        boolean sameMajor = false;
        for (Iterator<String> it = rang.keys(); it.hasNext(); ) {
            String key = it.next();
            JSONObject flood = rang.optJSONObject(key);
            if (flood == null || flood.has("h") || flood.has("b") || !key.endsWith("@" + n.place) || key.equals(n.event + "@" + n.place)) continue;
            if (told.optLong(key, 0) <= now || now - flood.optLong("s", 0) > SEEN_MS) continue;
            boolean its = !river.isEmpty() && river.equals(flood.optString("r"));
            any = true;
            outlined |= flood.optBoolean("o");
            asBad |= flood.optInt("l", 0) >= level;
            same |= its;
            sameMajor |= its && flood.optInt("l", 0) == 2 && now - flood.optLong("t", 0) <= HOUR_MS;
        }
        if (!any) return false;
        // A gauge's warning that doesn't say how bad it gets may be anything. One without a gauge (FA) never says it, but it
        // says what happens: without that (too long for our server's message) it may be a dam.
        if (!Rivers.says(n.props) && !(n.event.contains(".FA.W.") && text.contains("* WHAT..."))) return same;
        if (level == 2) return sameMajor;
        if (n.props.has(NightRules.AREA) && !outlined) return false;
        return asBad;
    }

    /** Notes that this one was shown with a sound. */
    static void rang(JSONObject rang, WarningRules.News n, long now) throws JSONException {
        if (!is(n.props)) return;
        JSONObject flood = new JSONObject().put("t", now);
        put(flood, n.props, WarningRules.floodLevel(n.props), now);
        rang.put(n.event + "@" + n.place, flood);
    }
}
