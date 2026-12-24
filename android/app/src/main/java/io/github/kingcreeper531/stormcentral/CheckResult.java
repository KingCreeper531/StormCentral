package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What a check came to, for the page: codes and numbers, which it says in the person's language (src/lib/native/last-check.ts).
 *
 * <p>src/lib/native/last-checks.json holds both sides to the same answers (CheckResultTest). Nothing of Android in here, so
 * that test runs without a phone.
 */
final class CheckResult {

    /** Nothing was checked: the page hasn't saved the settings, they switch notifications off, or Android blocks them. */
    static final String UNSAVED = "unsaved", OFF = "off", BLOCKED = "blocked";
    /** What failed. The first two name the place. */
    static final String NOT_COVERED = "notCovered", WARNINGS = "warnings", LIGHTNING = "lightning", SPOTTER = "spotter", BRIEFING = "briefing", RAIN = "rain", STORMS = "storms", ACTIVITY = "activity";

    private final JSONObject json = new JSONObject();
    private final JSONArray problems = new JSONArray();

    private CheckResult() {}

    /** It didn't get as far as checking. */
    static CheckResult not(String why) {
        return new CheckResult().put("not", why);
    }

    static CheckResult failed(Exception e) {
        return new CheckResult().put("error", e.getClass().getSimpleName());
    }

    /** {@code watched}: places to check. */
    static CheckResult of(int watched) {
        return new CheckResult().put("watched", watched);
    }

    /** {@code known}: places whose warnings could be asked for. {@code warnings}: those in effect there that somebody chose to hear about. {@code sent}: notifications. */
    CheckResult counted(int known, int warnings, int sent) {
        return put("known", known).put("warnings", warnings).put("sent", sent);
    }

    void problem(String what) {
        problem(what, null);
    }

    void problem(String what, String place) {
        try {
            JSONObject p = new JSONObject().put("what", what);
            if (place != null) p.put("place", place);
            problems.put(p);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    boolean isError() {
        return json.has("error");
    }

    private CheckResult put(String key, Object value) {
        try {
            json.put(key, value);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
        return this;
    }

    @Override
    public String toString() {
        return (problems.length() > 0 ? put("problems", problems) : this).json.toString();
    }
}
