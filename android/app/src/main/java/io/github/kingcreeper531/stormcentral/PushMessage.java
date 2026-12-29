package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What our server woke this phone for, once {@link PushCrypto} has opened it. The short names are explained above
 * packNews in src/lib/server/push/news.ts, and src/lib/server/push/testing/for-phones.json holds both sides to the
 * same messages. A warning becomes what the National Weather Service would have sent, so that everything after this,
 * from {@link WarningRules} to the words of the notification, is the same as after the phone's own check.
 *
 * <p>Nothing in it is taken on trust: with one thing not as it should be, the message only says "look for yourself".
 */
final class PushMessage {

    /** LOOK: there's something, but not what: ask the National Weather Service. */
    enum Kind { WARNING, TEST, LOOK }

    /** "2026.KTAE.FF.W.0062" */
    private static final Pattern EVENT = Pattern.compile("(\\d{4})\\.([A-Z]{4}\\.[A-Z]{2}\\.[A-Z]\\.(?!0000)\\d{4})");
    private static final Pattern ZONE = Pattern.compile("[A-Z]{3}\\d{3}");
    /** Before the code of a zone for fire weather: the same code can stand for another area in a forecast. */
    static final String FIRE = "fire/";

    /** Years 2020 to 2100, in seconds. */
    private static final long EARLIEST = 1_577_836_800L;
    private static final long LATEST = 4_102_444_800L;

    /**
     * One older than this may be about a warning that has been cancelled since, or has moved on: Google keeps messages for
     * a phone that's off for up to an hour, and nothing calls them back.
     */
    private static final long LATE_MS = 5 * 60_000L;

    final Kind kind;
    /** When our server sent it (epoch ms). */
    final long at;
    /** A warning's "properties", as api.weather.gov has them. */
    final JSONObject warning;
    /** Its outlines, each lat, lon, lat, lon… or null when it goes by zones. */
    private final double[][] rings;
    private final Set<String> zones;

    private PushMessage(Kind kind, long at, JSONObject warning, double[][] rings, Set<String> zones) {
        this.kind = kind;
        this.at = at;
        this.warning = warning;
        this.rings = rings;
        this.zones = zones;
    }

    static PushMessage read(String text) {
        try {
            JSONObject o = new JSONObject(text);
            if (whole(o, "v", 1, 1) == 1) {
                long at = whole(o, "at", EARLIEST * 1000, LATEST * 1000);
                String kind = string(o, "t", 20);
                if ("test".equals(kind)) return new PushMessage(Kind.TEST, at, null, null, null);
                if ("warn".equals(kind) && !o.has("p")) return new PushMessage(Kind.WARNING, at, warning(o), rings(o), zones(o));
            }
        } catch (JSONException | StackOverflowError e) {
            // From a newer server, or none of ours.
        }
        return new PushMessage(Kind.LOOK, 0, null, null, null);
    }

    /** {@code now}: by our server's clock. */
    boolean late(long now) {
        return now - at > LATE_MS;
    }

    /** Whether it takes the zones of a place to tell if it's in the area. */
    boolean goesByZones() {
        return kind == Kind.WARNING && rings == null;
    }

    /** Whether a place is in the area. {@code placeZones}: the counties and zones it's in, as in {@link #zones}. */
    boolean covers(double lat, double lon, Collection<String> placeZones) {
        if (kind != Kind.WARNING) return false;
        if (rings != null) return within(rings, lat, lon);
        for (String zone : placeZones) if (zones.contains(zone)) return true;
        return false;
    }

    /** Its outline as api.weather.gov has them (GeoJSON), or null when it goes by zones. */
    JSONObject area() throws JSONException {
        if (rings == null) return null;
        JSONArray outlines = new JSONArray();
        for (double[] ring : rings) {
            JSONArray points = new JSONArray();
            for (int i = 0; i < ring.length; i += 2) points.put(new JSONArray().put(ring[i + 1]).put(ring[i]));
            outlines.put(points);
        }
        return new JSONObject().put("type", "Polygon").put("coordinates", outlines);
    }

    // ---- Checking and turning into the NWS's form -----------------------------

    private static JSONObject warning(JSONObject o) throws JSONException {
        String event = string(o, "k", 200);
        String id = string(o, "i", 200);
        long sent = whole(o, "s", EARLIEST, LATEST);
        int flags = (int) whole(o, "f", 0, 1023);
        double danger = number(o.get("d"));
        // The place's own time, for the words of the notification.
        String zone = zone(o, "u", "Z");

        JSONArray references = new JSONArray();
        JSONObject parameters = new JSONObject();
        if (!event.equals(id)) {
            Matcher m = EVENT.matcher(event);
            if (!m.matches()) throw new JSONException("no event");
            int year = Integer.parseInt(m.group(1));
            int sentIn = Integer.parseInt(iso(sent).substring(0, 4));
            if (year > sentIn) throw new JSONException("from the future");
            // Its number is one of the year it began in, which only an earlier message would show.
            if (year < sentIn) references.put(new JSONObject().put("identifier", event).put("sent", year + "-12-31T23:59:59Z"));
            parameters.put("VTEC", new JSONArray().put("/O.CON." + m.group(2) + ".000000T0000Z-000000T0000Z/"));
        }
        JSONArray earlier = o.optJSONArray("r");
        for (int i = 0; earlier != null && i < Math.min(earlier.length(), 5); i++) references.put(new JSONObject().put("identifier", string(earlier.get(i), 200)));

        // The words and tags the danger is read from.
        StringBuilder says = new StringBuilder();
        if ((flags & 1) != 0) says.append("TORNADO EMERGENCY. ");
        if ((flags & 2) != 0) says.append("FLASH FLOOD EMERGENCY. ");
        if ((flags & 4) != 0) says.append("PARTICULARLY DANGEROUS SITUATION. ");
        if ((flags & 8) != 0) says.append("UNTIL FURTHER NOTICE. ");
        String name = string(o, "e", 100);
        if ((flags & 48) != 0) parameters.put("tornadoDetection", new JSONArray().put((flags & 16) != 0 ? "OBSERVED" : "POSSIBLE"));
        if ((flags & 64) != 0) parameters.put(name.contains("Thunderstorm") ? "thunderstormDamageThreat" : "flashFloodDamageThreat", new JSONArray().put("CONSIDERABLE"));
        if ((flags & 128) != 0) parameters.put("thunderstormDamageThreat", new JSONArray().put("DESTRUCTIVE"));
        // Declared, unless our server says that it's one by its words only.
        int own = flags & 3 & ~(o.has("m") ? (int) whole(o, "m", 0, 3) : 0);
        if ((own & 1) != 0) parameters.put("tornadoDamageThreat", new JSONArray().put("CATASTROPHIC"));
        if ((own & 2) != 0) parameters.put("flashFloodDamageThreat", new JSONArray().put("CATASTROPHIC"));
        // A flood's own lines, from which its river and its crest are read. They say how bad it is, too.
        String flood = o.has("b") ? string(o, "b", 1000) : "";
        if (!flood.isEmpty()) says.append(flood);
        else if ((flags & 768) != 0) says.append("* WHAT...").append((flags & 512) != 0 ? "MAJOR" : "MODERATE").append(" FLOODING.");

        // Another line of the bulletin: where a tornado will be when, or that this takes the place of a worse one (Said.java).
        if (o.has("l")) says.append("\n\n").append(string(o, "l", 700));
        // What a hurricane's bulletin tells people to do.
        if (o.has("q")) says.append("\n\n").append(Said.TOLD_TO[(int) whole(o, "q", 0, Said.TOLD_TO.length - 1)]);

        JSONObject props = new JSONObject()
                .put("id", id)
                .put("event", name)
                .put("messageType", "Alert")
                // In the place's own time: "tomorrow" in the text goes by it.
                .put("sent", flood.isEmpty() ? iso(sent) : iso(sent, zone))
                // One that goes on until further notice has no end, only a time its message runs out.
                .put((flags & 8) != 0 ? "expires" : "ends", iso(whole(o, "x", EARLIEST, LATEST), zone))
                .put("headline", o.has("h") && "".equals(o.get("h")) ? "" : string(o, "h", 200))
                .put("description", says.toString())
                .put("references", references)
                .put("parameters", parameters);
        if (o.has("o")) props.put("onset", iso(whole(o, "o", EARLIEST, LATEST), zone(o, "w", zone)));
        // Our server says 3 of an emergency that is only named, too: older versions of this know no other.
        // And 0 of a civil emergency message, whatever it orders.
        double level = CivilOrders.ordered(props) ? 0 : WarningRules.dangerLevel(props);
        if ((level == WarningRules.NAMED_ONLY ? 3 : level) != danger) throw new JSONException("not as dangerous as it says");
        return props;
    }

    private static double[][] rings(JSONObject o) throws JSONException {
        if (o.has("g") == o.has("z")) throw new JSONException("one area, not two or none");
        if (!o.has("g")) return null;
        JSONArray all = o.getJSONArray("g");
        double[][] rings = new double[all.length()][];
        for (int r = 0; r < rings.length; r++) {
            JSONArray ring = all.getJSONArray(r);
            if (ring.length() < 6 || ring.length() % 2 != 0) throw new JSONException("no outline");
            rings[r] = new double[ring.length()];
            for (int i = 0; i < rings[r].length; i++) {
                double max = i % 2 == 0 ? 90 : 360;
                double degrees = number(ring.get(i));
                // Written so that no number at all (NaN) fails too.
                if (!(Math.abs(degrees) <= max)) throw new JSONException("not on Earth");
                rings[r][i] = degrees;
            }
        }
        if (rings.length == 0) throw new JSONException("no outline");
        return rings;
    }

    private static Set<String> zones(JSONObject o) throws JSONException {
        if (o.has("g")) return null;
        Set<String> zones = new HashSet<>();
        for (String list : new String[] {"z", "y"}) {
            JSONArray codes = o.has(list) ? o.getJSONArray(list) : new JSONArray();
            for (int i = 0; i < codes.length(); i++) {
                String code = string(codes.get(i), 6);
                if (!ZONE.matcher(code).matches()) throw new JSONException("no zone");
                zones.add("y".equals(list) ? FIRE + code : code);
            }
        }
        if (zones.isEmpty()) throw new JSONException("no zones");
        return zones;
    }

    private static double number(Object value) throws JSONException {
        if (!(value instanceof Number)) throw new JSONException("not a number");
        return ((Number) value).doubleValue();
    }

    private static long whole(JSONObject o, String key, long min, long max) throws JSONException {
        double n = number(o.get(key));
        if (!(n >= min && n <= max) || n != Math.rint(n)) throw new JSONException(key + " can't be");
        return (long) n;
    }

    private static String string(JSONObject o, String key, int max) throws JSONException {
        return string(o.get(key), max);
    }

    /** One line of text. */
    private static String string(Object value, int max) throws JSONException {
        if (!(value instanceof String)) throw new JSONException("not text");
        String s = ((String) value).replaceAll("[\\s\\p{Cntrl}]+", " ").trim();
        if (s.isEmpty() || s.length() > max) throw new JSONException("no text, or too long");
        return s;
    }

    private static String iso(long seconds) {
        return iso(seconds, "Z");
    }

    /** {@code zone}: "Z" or "-06:00", which the time is written in. */
    private static String iso(long seconds, String zone) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("Z".equals(zone) ? "UTC" : "GMT" + zone));
        return f.format(new Date(seconds * 1000)) + zone;
    }

    /** Minutes from UTC as "-06:00", or {@code none} when it isn't said. */
    private static String zone(JSONObject o, String key, String none) throws JSONException {
        if (!o.has(key)) return none;
        long minutes = whole(o, key, -14 * 60, 14 * 60);
        return String.format(Locale.US, "%s%02d:%02d", minutes < 0 ? "-" : "+", Math.abs(minutes) / 60, Math.abs(minutes) % 60);
    }

    /** The outlines of a GeoJSON shape, in the same form as a message's. */
    static double[][] outline(JSONObject geometry) throws JSONException {
        JSONArray coordinates = geometry.getJSONArray("coordinates");
        JSONArray polygons = "MultiPolygon".equals(geometry.optString("type")) ? coordinates : new JSONArray().put(coordinates);
        List<double[]> rings = new ArrayList<>();
        for (int p = 0; p < polygons.length(); p++) {
            for (int r = 0; r < polygons.getJSONArray(p).length(); r++) {
                JSONArray points = polygons.getJSONArray(p).getJSONArray(r);
                double[] ring = new double[points.length() * 2];
                for (int i = 0; i < points.length(); i++) {
                    ring[2 * i] = points.getJSONArray(i).getDouble(1);
                    ring[2 * i + 1] = points.getJSONArray(i).getDouble(0);
                }
                if (ring.length > 0) rings.add(ring);
            }
        }
        return rings.toArray(new double[0][]);
    }

    // ---- What the phone asks for ----------------------------------------------

    /** The groups of the settings, in the order of the bits our server knows them by. */
    private static final String[] KINDS = {"tornado", "severe", "flood", "tropical", "winter", "heat", "wind", "fire", "other"};

    static int kinds(JSONObject settings) {
        JSONObject categories = settings.optJSONObject("categories");
        int bits = 0;
        for (int i = 0; i < KINDS.length; i++) if (categories == null || categories.optBoolean(KINDS[i], true)) bits |= 1 << i;
        return bits;
    }

    /** The map square a point is in ({@code squareAt} in src/lib/server/push/squares.ts). */
    static String square(double lat, double lon) {
        long col = (long) Math.floor((lon - 360 * Math.floor((lon + 180) / 360)) * 4);
        return (long) Math.floor(Math.min(lat, 89.9) * 4) + ":" + col;
    }

    // ---- Where ----------------------------------------------------------------

    /** Inside an odd number of the outlines ({@code within} in src/lib/server/push/squares.ts). */
    static boolean within(double[][] rings, double lat, double lon) {
        boolean inside = false;
        for (double[] ring : rings) {
            double y = ring[ring.length - 2];
            double x = ring[ring.length - 1];
            // How far east of the place the outline is, on and on past the date line.
            double east = turn(x - lon);
            for (int i = 0; i < ring.length; i += 2) {
                double nextY = ring[i];
                double nextX = ring[i + 1];
                double nextEast = east + turn(nextX - x);
                if (y > lat != nextY > lat && east + (nextEast - east) * (lat - y) / (nextY - y) > 0) inside = !inside;
                y = nextY;
                x = nextX;
                east = nextEast;
            }
        }
        return inside;
    }

    /** The shorter way around. */
    private static double turn(double degrees) {
        return degrees - 360 * Math.round(degrees / 360);
    }
}
