package io.github.kingcreeper531.stormcentral;

import java.util.Calendar;
import java.util.Locale;
import java.util.SimpleTimeZone;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Reads the times in the app's and the NWS's JSON. Nothing of Android in it, so it's tested without a phone. */
final class IsoTime {

    /** For a missing or unreadable time. */
    static final long NONE = Long.MIN_VALUE;

    private static final Pattern ISO = Pattern.compile(
            "(\\d{4})-(\\d{2})-(\\d{2})[T ](\\d{2}):(\\d{2})(?::(\\d{2})(?:[.,](\\d+))?)?"
                    + "(Z|z|[+-]\\d{2}(?::?\\d{2})?)?");

    private IsoTime() {}

    /**
     * Parses an ISO 8601 date-time ("2026-10-07T19:05:00Z", "...T19:05:00.123Z",
     * "...T14:05:00-05:00", "...T14:05") to epoch milliseconds. A time without
     * an offset is read as UTC. Returns {@link #NONE} when it cannot.
     */
    static long parse(String s) {
        if (s == null) return NONE;
        Matcher m = ISO.matcher(s.trim());
        if (!m.matches()) return NONE;
        Calendar calendar = Calendar.getInstance(TimeZone.getTimeZone("UTC"), Locale.US);
        calendar.clear();
        calendar.set(
                Integer.parseInt(m.group(1)),
                Integer.parseInt(m.group(2)) - 1,
                Integer.parseInt(m.group(3)),
                Integer.parseInt(m.group(4)),
                Integer.parseInt(m.group(5)),
                m.group(6) == null ? 0 : Integer.parseInt(m.group(6)));
        long millis = calendar.getTimeInMillis();
        String fraction = m.group(7);
        if (fraction != null) {
            String ms = (fraction + "00").substring(0, 3);
            millis += Integer.parseInt(ms);
        }
        return millis - offset(m.group(8));
    }

    /** The zone a time is written in ("...T14:05:00-05:00"), or null when it has none of its own: in UTC, or without an offset. */
    static TimeZone zone(String s) {
        Matcher m = ISO.matcher(s == null ? "" : s.trim());
        if (!m.matches() || m.group(8) == null || m.group(8).equalsIgnoreCase("Z")) return null;
        return new SimpleTimeZone((int) offset(m.group(8)), m.group(8));
    }

    private static long offset(String zone) {
        if (zone == null || zone.equalsIgnoreCase("Z")) return 0;
        String digits = zone.substring(1).replace(":", "");
        int hours = Integer.parseInt(digits.substring(0, 2));
        int minutes = digits.length() >= 4 ? Integer.parseInt(digits.substring(2, 4)) : 0;
        long offset = (hours * 60L + minutes) * 60_000L;
        return zone.charAt(0) == '-' ? -offset : offset;
    }
}
