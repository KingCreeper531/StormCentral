package io.github.kingcreeper531.stormcentral;

import java.util.TimeZone;

/**
 * By whose clock a time is said: that of the people at the place, not of the office that wrote the warning, which is an
 * hour off for Panama City, Dothan or Phenix City. Named where this phone shows another. As on the page (clockOf in
 * src/lib/alerting/format.ts); src/lib/alerting/place-clock-checks.json holds both to the same: change them together.
 * Nothing of Android in here, so it's tested without a phone.
 */
final class PlaceClock {

    /** Each zone, and what it's called in winter and in summer. */
    private static final String[][] ZONES = {
            {"America/New_York", "EST", "EDT"},
            {"America/Chicago", "CST", "CDT"},
            {"America/Denver", "MST", "MDT"},
            {"America/Phoenix", "MST", "MST"},
            {"America/Los_Angeles", "PST", "PDT"},
            {"Pacific/Honolulu", "HST", "HST"},
            {"America/Puerto_Rico", "AST", "AST"},
            {"America/Anchorage", "AKST", "AKDT"},
            {"America/Adak", "HAST", "HADT"},
    };

    /** West, east, south, north, and which of the zones: where a place's zone is told by where it lies (src/lib/us-clocks.ts says how they were found). */
    private static final double[][] SURE = {
            {-84.5, -66, 24, 50, 0},
            {-86.3, -84, 38.1, 46, 0},
            {-100.2, -90.5, 24, 50, 1},
            {-91, -86, 30, 36.5, 1},
            {-91, -87.6, 40, 45, 1},
            {-113.9, -105.1, 37, 48.9, 2},
            {-109, -105.1, 24, 38, 2},
            {-106, -102.1, 37, 40.9, 2},
            {-117, -113, 42, 44.7, 2},
            {-114, -109.1, 24, 34.8, 3},
            {-126, -118.3, 24, 50, 4},
            {-119, -114.8, 32, 41, 4},
            {-119, -117.1, 46.1, 48.9, 4},
            {-161, -154, 18, 23, 5},
            {-68, -64, 17, 19, 6},
            {-168.9, -141, 52, 72, 7},
            {-180, -169.6, 51, 53.5, 8},
            {172, 180, 51, 53.5, 8},
            {-85.05, -84.99, 32.4, 32.52, 0},
            {-114.08, -114.04, 40.725, 40.75, 2},
            {-86.05, -85.45, 30.05, 32.8, 1},
            {-85.5, -85.15, 30.25, 31.9, 1},
            {-85.5, -85.05, 30.4, 31.1, 1},
            {-109.95, -109, 35.25, 37, 2},
            {-111.1, -109, 36.43, 37, 2},
            {-111.3, -111.23, 36.12, 36.2, 2},
    };

    private static final long HOUR = 3_600_000L;

    final TimeZone zone;
    /** Its name in winter and in summer; null for this phone's own, empty for one known only by its offset. */
    private final String[] letters;

    private PlaceClock(TimeZone zone, String[] letters) {
        this.zone = zone;
        this.letters = letters;
    }

    /** This phone's. */
    static PlaceClock own() {
        return new PlaceClock(TimeZone.getDefault(), null);
    }

    /** That of a place in the US. Near the border of two zones where it lies doesn't tell, and it's this phone's. */
    static PlaceClock at(double lat, double lon) {
        return in(zoneAt(lat, lon));
    }

    /** That of a zone the page has named ("America/Chicago"); this phone's for null or one that isn't in the list. */
    static PlaceClock in(String zone) {
        for (String[] z : ZONES) if (z[0].equals(zone)) return new PlaceClock(TimeZone.getTimeZone(zone), new String[] {z[1], z[2]});
        return own();
    }

    /** The one a time is written by ("...T15:12:00-05:00"): Canada's are in the place's own. This phone's for one without. */
    static PlaceClock written(String iso) {
        TimeZone zone = IsoTime.zone(iso);
        return zone == null ? own() : new PlaceClock(zone, new String[0]);
    }

    /** "America/Chicago", or null where it can't be told. */
    static String zoneAt(double lat, double lon) {
        for (double[] b : SURE) if (lon > b[0] && lon < b[1] && lat > b[2] && lat < b[3]) return ZONES[(int) b[4]][0];
        return null;
    }

    /** What to call it at an instant: "CST", or "" where this phone shows the same. Also in the hour that comes twice when summer time ends. */
    String name(long ms, String local) {
        if (letters == null) return "";
        int off = zone.getOffset(ms);
        boolean same = off == TimeZone.getDefault().getOffset(ms);
        if (letters.length == 0) return same ? "" : local;
        boolean twice = zone.getOffset(ms - HOUR) > off || zone.getOffset(ms + HOUR) < off;
        return same && !twice ? "" : letters[off > zone.getRawOffset() ? 1 : 0];
    }

    /** {@link #name} in the app's language, with a space before it. */
    String after(long ms, boolean es) {
        String name = name(ms, es ? "hora local" : "local time");
        return name.isEmpty() ? "" : " " + name;
    }
}
