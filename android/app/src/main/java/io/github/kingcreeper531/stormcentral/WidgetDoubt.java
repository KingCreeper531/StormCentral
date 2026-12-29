package io.github.kingcreeper531.stormcentral;

import org.json.JSONObject;

/**
 * Whether a widget without a warning has to say that nobody knows of one: beside a fresh temperature its silence reads
 * like "none". From {@code "warnings"} in its snapshot (widgetWarnings in src/components/alerts/keep-widget.tsx), without anything of
 * Android in it.
 */
final class WidgetDoubt {

    /** Nothing to say: the list is known, or nobody warns there. */
    static final long NONE = -1;
    /** It was never known. */
    static final long NEVER = 0;

    /** The last answer lacked something, or none came: older than this it's no "none", as on the page (STALE_MS in src/lib/alerts.ts). */
    private static final long UNSURE_MS = 10 * 60_000L;
    /** Nothing went wrong, but nobody has asked since: the checks come every 15 minutes, and later while the phone dozes. */
    private static final long LEFT_MS = 60 * 60_000L;

    private WidgetDoubt() {}

    /** When the place's warnings were last known in full, if that is to be said; else {@link #NONE} or {@link #NEVER}. By the phone's clock. */
    static long since(JSONObject snapshot, long now) {
        JSONObject warnings = snapshot == null ? null : snapshot.optJSONObject("warnings");
        if (warnings == null) return NONE;
        long at = IsoTime.parse(WarningRules.str(warnings, "at"));
        if (at == IsoTime.NONE) return NEVER;
        return now - at > (warnings.optBoolean("unsure", false) ? UNSURE_MS : LEFT_MS) ? at : NONE;
    }
}
