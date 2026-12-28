package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * A place's warnings by our server, for when the weather service doesn't answer this phone: on December 28, 2026 its lists
 * gave nothing but errors for half an hour, and with the app closed nobody was told of a new warning. Our server goes on
 * with what else there is (placeList in src/lib/feeds/everything.ts). Turned into the weather service's own form here, so
 * that the same rules read it, and an event has the same name from both and isn't told twice.
 *
 * <p>src/lib/alerting/server-list-checks.json has both forms of the same warnings (ServerListTest and server-list.test.ts).
 */
final class ServerList {

    private ServerList() {}

    /**
     * Its answer in the form of the weather service's. With {@code updated} only when it's whole, as {@link CanadaText#asNws}
     * has it: else it may lack a warning, or be old, and nothing is over because of it. {@code changed}: when what it knows
     * is from, where it says so. Null without a list.
     */
    static JSONObject asNws(JSONObject answer) throws JSONException {
        JSONArray alerts = answer.optJSONArray("alerts");
        // It says so of a place the weather service doesn't warn for.
        if (alerts == null || (answer.has("covered") && !answer.optBoolean("covered"))) return null;
        JSONArray features = new JSONArray();
        for (int i = 0; i < alerts.length(); i++) {
            JSONObject a = alerts.optJSONObject(i);
            // One that can't be told is counted as unread, never left out as if there were none.
            if (a == null || WarningRules.str(a, "event").isEmpty()) features.put(new JSONObject().put("properties", JSONObject.NULL));
            else if (hasName(a)) features.put(new JSONObject().put("geometry", a.isNull("geometry") ? JSONObject.NULL : a.opt("geometry")).put("properties", properties(a)));
        }
        JSONObject out = new JSONObject().put("features", features);
        String changed = WarningRules.str(answer, "listChanged"), others = WarningRules.str(answer, "othersUpdated");
        // The older of the two: what was taken back since must not be told again.
        if (!others.isEmpty() && (changed.isEmpty() || IsoTime.parse(others) < IsoTime.parse(changed))) changed = others;
        if (!changed.isEmpty()) out.put("changed", changed);
        if (!others.isEmpty()) out.put("mapped", true);
        boolean whole = !answer.optBoolean("partial") && answer.optInt("unread") == 0 && !answer.has("old") && !answer.has("from") && features.length() == alerts.length();
        return whole && !changed.isEmpty() ? out.put("updated", changed) : out;
    }

    /** An alert may take this long from its sending until the weather service's list has it (ON_LIST_MS in src/lib/alerts.ts). */
    private static final long ON_LIST_MS = 5 * 60_000L;

    /**
     * Whether one from the weather service's map, which our server takes for whole counties while there's no list, was sent
     * before the place's last whole list ({@code listedAt}): that would have had it, so it's over, or for the next county
     * (withOthers in src/lib/alerts.ts). One told before isn't lost by this: a part of a list takes nothing away.
     */
    static boolean isOld(JSONObject list, JSONObject props, long listedAt, long now) {
        long sent = IsoTime.parse(WarningRules.str(props, "sent"));
        return list.optBoolean("mapped") && !props.has(NightRules.AREA) && listedAt > 0 && listedAt <= now && sent != IsoTime.NONE && sent <= listedAt - ON_LIST_MS;
    }

    /** Whether the weather service will call it the same: by the event's number, or by the message's own id. Else it would be told again after. */
    private static boolean hasName(JSONObject a) {
        return !WarningRules.str(a, "vtec").isEmpty() || WarningRules.str(a, "id").startsWith("urn:oid:");
    }

    private static JSONObject properties(JSONObject a) throws JSONException {
        JSONObject parameters = new JSONObject();
        String vtec = WarningRules.str(a, "vtec");
        if (!vtec.isEmpty()) parameters.put("VTEC", new JSONArray().put(vtec));
        String event = WarningRules.str(a, "event");
        // Our server puts the office's own headline in the place of the usual one, a statement's already as it's told.
        String headline = WarningRules.str(a, "headline");
        if (!headline.isEmpty() && !StatementHeadline.isStatement(event)) parameters.put("NWSheadline", new JSONArray().put(headline));
        JSONObject hazards = a.optJSONObject("hazards");
        String tornado = WarningRules.str(hazards, "tornado"), threat = WarningRules.str(hazards, "damageThreat");
        if (!tornado.isEmpty()) parameters.put("tornadoDetection", new JSONArray().put(tornado));
        if (!threat.isEmpty()) parameters.put(event.contains("Thunderstorm") ? "thunderstormDamageThreat" : event.startsWith("Tornado") ? "tornadoDamageThreat" : "flashFloodDamageThreat", new JSONArray().put(threat));
        // An emergency, or a particularly dangerous situation, that only the tags say: the danger is read from the words.
        StringBuilder says = new StringBuilder(WarningRules.str(a, "description"));
        JSONArray tags = a.optJSONArray("tags");
        for (int i = 0; tags != null && i < tags.length(); i++) {
            String tag = tags.optString(i);
            if (tag.endsWith(" EMERGENCY")) add(says, tag);
            else if ("PDS".equals(tag)) add(says, "PARTICULARLY DANGEROUS SITUATION");
        }
        // Of the map's, without its text: a river's flood without an end goes on, and its message only runs out.
        if (a.optBoolean("lean") && a.isNull("ends") && event.matches("Flood (Warning|Advisory)")) add(says, "UNTIL FURTHER NOTICE");
        JSONArray references = new JSONArray();
        JSONArray earlier = a.optJSONArray("references");
        for (int i = 0; earlier != null && i < earlier.length(); i++) references.put(new JSONObject().put("identifier", earlier.optString(i)).put("sent", a.has("issued") ? a.optString("issued") : a.optString("sent")));
        JSONObject props = new JSONObject().put("parameters", parameters).put("references", references).put("description", says.toString()).put("messageType", "Alert").put("status", "Actual");
        for (String key : new String[] {"id", "event", "sent", "effective", "onset", "expires", "ends", "headline", "severity", "areaDesc", "instruction"}) if (!a.isNull(key)) props.put(key, a.get(key));
        // The archive's word for not saying: left out, so that the kind's usual one counts, as with a message of our server.
        if ("Unknown".equals(props.opt("severity"))) props.remove("severity");
        return props;
    }

    /** Words the danger is read from, where the text doesn't have them, or there is none. */
    private static void add(StringBuilder says, String words) {
        if (!says.toString().toUpperCase(java.util.Locale.US).replaceAll("\\s+", " ").contains(words)) says.append(says.length() > 0 ? "\n\n" : "").append(words).append('.');
    }
}
