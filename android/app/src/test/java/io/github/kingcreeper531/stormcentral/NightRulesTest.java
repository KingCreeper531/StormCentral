package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.TimeZone;

/** What the alarm for tornado warnings rings for, how long, and what it says. */
public class NightRulesTest {

    private final TimeZone machine = TimeZone.getDefault();

    /** A phone on the place's own time, as most are. */
    @Before
    public void phoneThere() {
        TimeZone.setDefault(TimeZone.getTimeZone("America/Chicago"));
    }

    @After
    public void machineAgain() {
        TimeZone.setDefault(machine);
    }

    private static final long MINUTE = 60_000L;
    /** 2:15 AM in Oklahoma. */
    private static final long NOW = IsoTime.parse("2026-05-19T02:15:00-05:00");
    private static final String HOME = "home";
    private static final String CABIN = "cabin";
    /** 15 miles from home, in the same warnings. */
    private static final String MUM = "mum";

    private static JSONObject warning(String event, String vtec, String ends) throws JSONException {
        return new JSONObject().put("event", event).put("id", "urn:" + vtec).put("sent", "2026-05-19T02:14:00-05:00").put("onset", "2026-05-19T02:14:00-05:00")
                .put("expires", ends).put("ends", ends).put("headline", event + " issued").put(NightRules.AREA, square(-98))
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put(vtec)));
    }

    private static JSONObject tornado(String does, String ends) throws JSONException {
        return warning("Tornado Warning", "/O." + does + ".KOUN.TO.W.0031.260519T0714Z-260519T0800Z/", ends);
    }

    private static JSONObject flood(String does, String ends) throws JSONException {
        return warning("Flash Flood Warning", "/O." + does + ".KOUN.FF.W.0012.260519T0714Z-260519T0900Z/", ends);
    }

    private static JSONObject tagged(JSONObject props, String tag, String says) throws JSONException {
        props.getJSONObject("parameters").put(tag, new JSONArray().put(says));
        return props;
    }

    /** A degree of longitude and latitude from {@code west} on. */
    private static JSONObject square(double west) {
        try {
            double east = west + 1;
            return new JSONObject().put("type", "Polygon").put("coordinates", new JSONArray().put(new JSONArray("[[" + west + ",35],[" + east + ",35],[" + east + ",36],[" + west + ",36],[" + west + ",35]]")));
        } catch (JSONException e) {
            throw new AssertionError(e);
        }
    }

    private static JSONObject place(String id, String name, double lat, double lon) throws JSONException {
        return new JSONObject().put("id", id).put("name", name).put("lat", lat).put("lon", lon);
    }

    /** A phone with the alarm on whose places are checked again and again, as AlertsWorker and NightAlarm do it. */
    private static final class Night {
        final JSONObject told = new JSONObject();
        final JSONObject levels = new JSONObject();
        final List<JSONObject> places = new ArrayList<>();
        JSONObject known = new JSONObject();
        JSONArray ringing = new JSONArray();
        /** How often it began to ring. */
        int rang;
        boolean on = true;

        Night() throws JSONException {
            places.add(place(HOME, "Home", 35.5, -97.5));
        }

        void check(long now, long changed, JSONObject... listed) throws JSONException {
            check(HOME, now, changed, listed);
        }

        void check(String place, long now, long changed, JSONObject... listed) throws JSONException {
            List<JSONObject> all = Arrays.asList(listed);
            tell(place, all, NightRules.flood(all, now), now);
            for (JSONObject p : places) {
                if (!place.equals(p.getString("id"))) continue;
                String before = ringing.toString();
                ringing = NightRules.left(ringing, p, all, told, false, now, now, changed);
                NightRules.again(known, NightRules.gone(new JSONArray(before), ringing), now);
            }
        }

        /** A message of our server's: only the warning itself. */
        void message(String place, long now, JSONObject warning) throws JSONException {
            tell(place, Arrays.asList(warning), true, now);
        }

        private void tell(String place, List<JSONObject> all, boolean flood, long now) throws JSONException {
            List<JSONObject> in = new ArrayList<>();
            for (JSONObject props : all) if (WarningRules.inEffect(props, now)) in.add(props);
            Collection<WarningRules.News> news = WarningRules.newsFor(told, levels, in, place, now);
            if (on) {
                List<JSONObject> items = NightRules.due(known, news, in, told, place, places, flood, false, now, now);
                // It's kept as text between two checks.
                known = new JSONObject(known.toString());
                if (!items.isEmpty()) {
                    ringing = NightRules.add(ringing, items, now);
                    rang++;
                }
            }
            for (WarningRules.News n : news) WarningRules.remember(told, levels, n);
        }

        /** "I'm awake". */
        void awake() {
            ringing = new JSONArray();
        }

        List<NightRules.Part> parts(long now) {
            return NightRules.parts(ringing, now, false, false);
        }

        String title(long now) {
            return NightRules.title(parts(now), false);
        }

        String text(long now) {
            return NightRules.text(parts(now));
        }
    }

    @Test
    public void ringsForTheWorstWarningsOnly() throws Exception {
        String ends = "2026-05-19T03:00:00-05:00";
        assertEquals("tornado", NightRules.kind(tornado("NEW", ends)));
        assertEquals("tornado", NightRules.kind(tagged(tornado("NEW", ends), "tornadoDamageThreat", "CONSIDERABLE")));
        assertEquals("tornado", NightRules.kind(tagged(tornado("NEW", ends), "tornadoDamageThreat", "CATASTROPHIC")));
        assertEquals("tornado", NightRules.kind(warning("Severe Weather Statement", "", ends).put("description", "...TORNADO EMERGENCY FOR MOORE...")));
        assertEquals("wind", NightRules.kind(warning("Extreme Wind Warning", "", ends)));
        assertEquals("flood", NightRules.kind(tagged(flood("NEW", ends), "flashFloodDamageThreat", "CATASTROPHIC")));
        for (String event : new String[] {"Tornado Watch", "Severe Thunderstorm Warning", "Severe Thunderstorm Watch", "Flash Flood Warning", "Flash Flood Watch", "Flood Warning", "Flood Advisory",
                "High Wind Warning", "Hurricane Warning", "Tsunami Warning", "Special Weather Statement", "Blizzard Warning", "Red Flag Warning"}) {
            assertEquals(event, "", NightRules.kind(warning(event, "", ends)));
        }
        assertEquals("", NightRules.kind(tagged(flood("NEW", ends), "flashFloodDamageThreat", "CONSIDERABLE")));
        assertEquals("", NightRules.kind(tagged(warning("Severe Thunderstorm Warning", "", ends), "tornadoDetection", "POSSIBLE")));
        assertEquals("", NightRules.kind(warning("Tornado Watch", "", ends).put("description", "TORNADO EMERGENCY")));
        // Near isn't enough, and neither is not knowing.
        assertEquals(0, NightRules.level(tornado("NEW", ends), 35.5, -97.5), 0);
        assertEquals(-1, NightRules.level(tornado("NEW", ends), 35.5, -98.01), 0);
        JSONObject unknown = tornado("NEW", ends);
        unknown.remove(NightRules.AREA);
        assertEquals(-1, NightRules.level(unknown, 35.5, -97.5), 0);
        assertEquals(1, NightRules.level(tagged(tornado("NEW", ends), "tornadoDetection", "OBSERVED"), 35.5, -97.5), 0);
        assertEquals(2, NightRules.level(tagged(tornado("NEW", ends), "tornadoDamageThreat", "CONSIDERABLE"), 35.5, -97.5), 0);
        assertEquals(3, NightRules.level(tagged(tornado("NEW", ends), "tornadoDamageThreat", "CATASTROPHIC"), 35.5, -97.5), 0);
    }

    /**
     * Told at 9 PM as considerable, and at 11 PM the words are all there is: those of the Austin/San Antonio office for the
     * Kerrville area, July 4, 2025; the times are made up. The declared one still rings after that.
     */
    @Test
    public void ringsForAnEmergencyThatComesAsAnUpdateByItsWordsOnly() throws Exception {
        String ends = "2026-05-19T03:00:00-05:00";
        long nine = IsoTime.parse("2026-05-18T21:00:00-05:00");
        Night night = new Night();
        JSONObject told = tagged(flood("NEW", ends), "flashFloodDamageThreat", "CONSIDERABLE").put("description", "Flash flooding is ongoing.");
        night.check(nine, nine, told);
        assertEquals(0, night.rang);
        JSONObject words = tagged(flood("CON", ends), "flashFloodDamageThreat", "CONSIDERABLE").put("description", "A Flash Flood Emergency remains in effect for areas along the \nGuadalupe River.");
        night.check(nine + 120 * MINUTE, nine + 120 * MINUTE, words);
        assertEquals(1, night.rang);
        assertEquals("Flash Flood Emergency: Home", night.title(nine + 120 * MINUTE));
        night.awake();
        night.check(nine + 130 * MINUTE, nine + 130 * MINUTE, words);
        assertEquals("not at every update", 1, night.rang);
        JSONObject declared = tagged(flood("CON", ends), "flashFloodDamageThreat", "CATASTROPHIC");
        night.check(nine + 140 * MINUTE, nine + 140 * MINUTE, declared);
        assertEquals(2, night.rang);
        night.awake();
        night.check(nine + 150 * MINUTE, nine + 150 * MINUTE, words);
        night.check(nine + 160 * MINUTE, nine + 160 * MINUTE, declared);
        assertEquals(2, night.rang);
    }

    /** From the texts of the National Weather Service. */
    @Test
    public void ringsForWhatTheWordsCallAnEmergency() throws Exception {
        String ends = "2026-05-19T03:00:00-05:00";
        JSONArray texts = WarningRulesTest.checks("emergency-checks.json").getJSONArray("texts");
        for (int i = 0; i < texts.length(); i++) {
            JSONObject t = texts.getJSONObject(i);
            if (t.getString("event").equals("Tornado Warning")) continue;
            JSONObject props = tagged(warning(t.getString("event"), "", ends), "flashFloodDamageThreat", "CONSIDERABLE").put("description", t.optString("description"));
            if (t.has("NWSheadline")) props.getJSONObject("parameters").put("NWSheadline", new JSONArray().put(t.getString("NWSheadline")));
            assertEquals(t.toString(), t.getString("is"), NightRules.kind(props));
        }

        // A tornado warning rings either way, but only an emergency is called one.
        Night night = new Night();
        night.check(NOW, NOW, tornado("NEW", ends).put("description", "The tornado emergency for Benton has been cancelled."));
        assertEquals("Tornado Warning: Home", night.title(NOW));
        // One comes after that, and rings again.
        night.awake();
        night.check(NOW + MINUTE, NOW + MINUTE, tagged(tornado("CON", ends), "tornadoDamageThreat", "CATASTROPHIC").put("description", "...TORNADO EMERGENCY FOR Mayfield..."));
        assertEquals("Tornado Emergency: Home", night.title(NOW));
        assertEquals(2, night.rang);
    }

    @Test
    public void knowsWhetherThePlaceIsInTheOutline() throws Exception {
        JSONArray square = new JSONArray("[[-98,35],[-97,35],[-97,36],[-98,36],[-98,35]]");
        JSONObject polygon = new JSONObject().put("type", "Polygon").put("coordinates", new JSONArray().put(square));
        assertTrue(NightRules.inside(polygon, 35.5, -97.5));
        assertFalse(NightRules.inside(polygon, 35.5, -96.999));
        assertFalse(NightRules.inside(polygon, 36.001, -97.5));
        JSONObject several = new JSONObject().put("type", "MultiPolygon").put("coordinates", new JSONArray().put(new JSONArray("[[[-90,30],[-89,30],[-89,31],[-90,31],[-90,30]]]")).put(new JSONArray().put(square)));
        assertTrue(NightRules.inside(several, 35.5, -97.5));
        assertFalse(NightRules.inside(several, 33, -93));
        assertFalse(NightRules.inside(null, 35.5, -97.5));
        assertFalse(NightRules.inside(new JSONObject(), 35.5, -97.5));
    }

    @Test
    public void ringsWhenAWarningIsNewOrWorseAndNeverForACorrectionOrItsEnd() throws Exception {
        Night night = new Night();
        String ends = "2026-05-19T02:45:00-05:00";
        night.check(NOW, NOW - MINUTE, tornado("NEW", ends));
        assertEquals(1, night.rang);
        assertEquals("Tornado Warning: Home", night.title(NOW));
        // Again, corrected, continued, longer.
        long now = NOW + MINUTE;
        for (String does : new String[] {"NEW", "COR", "CON", "EXT"}) {
            night.check(now += MINUTE, now, tornado(does, does.equals("EXT") ? "2026-05-19T03:15:00-05:00" : ends));
            assertEquals(does, 1, night.rang);
            assertEquals(does, 1, night.ringing.length());
        }
        assertTrue(night.text(now).startsWith("Until 3:15 AM."));
        // Worse.
        night.check(now += MINUTE, now, tagged(tornado("CON", ends), "tornadoDamageThreat", "CATASTROPHIC"));
        assertEquals(2, night.rang);
        assertEquals("Tornado Emergency: Home", night.title(now));
        // Over: cancelled, or no longer listed.
        night.check(now += MINUTE, now, tornado("CAN", ends));
        assertEquals(2, night.rang);
        assertEquals(0, night.ringing.length());
        night.check(now + MINUTE, now + MINUTE);
        assertEquals(2, night.rang);
    }

    @Test
    public void ringsForAThunderstormWarningThatTurnsIntoATornadoWarning() throws Exception {
        Night night = new Night();
        String ends = "2026-05-19T02:45:00-05:00";
        JSONObject severe = warning("Severe Thunderstorm Warning", "/O.NEW.KOUN.SV.W.0100.260519T0714Z-260519T0745Z/", ends);
        night.check(NOW, NOW, severe, flood("NEW", ends));
        assertEquals(0, night.rang);
        night.check(NOW + MINUTE, NOW + MINUTE, severe, flood("NEW", ends), tornado("NEW", ends));
        assertEquals(1, night.rang);
        assertEquals("Tornado Warning: Home", night.title(NOW));
    }

    @Test
    public void stopsAtOnceForAWarningThatIsCancelledByNameOrPastItsEnd() throws Exception {
        String ends = "2026-05-19T02:45:00-05:00";
        Night night = new Night();
        night.check(NOW, NOW - MINUTE, tornado("NEW", ends));
        night.check(NOW + MINUTE, NOW + MINUTE, tornado("CAN", ends));
        assertEquals(0, night.ringing.length());
        // Cancelled for a part, and going on here.
        night = new Night();
        night.check(NOW, NOW - MINUTE, tornado("NEW", ends));
        night.check(NOW + MINUTE, NOW + MINUTE, tornado("CAN", ends), tornado("CON", ends));
        assertEquals(1, night.ringing.length());
        // An older cancellation than the message it rings for, or in a list from before, ends nothing.
        night.check(NOW + 2 * MINUTE, NOW + 2 * MINUTE, tornado("CAN", ends).put("sent", "2026-05-19T02:05:00-05:00"));
        night.check(NOW + 2 * MINUTE, NOW - MINUTE, tornado("CAN", ends));
        assertEquals(1, night.ringing.length());
        // Its end, whatever the list says.
        night = new Night();
        night.check(NOW, NOW - MINUTE, tornado("NEW", "2026-05-19T02:17:00-05:00"));
        night.check(NOW + 2 * MINUTE, NOW - MINUTE);
        assertEquals(0, night.ringing.length());
    }

    @Test
    public void stopsForAWarningThatIsMissingOnlyAfterASecondListAMinuteNewer() throws Exception {
        String ends = "2026-05-19T02:45:00-05:00";
        JSONObject trimmed = tornado("CON", ends).put(NightRules.AREA, square(-99.2));
        JSONObject shapeless = tornado("CON", ends);
        shapeless.remove(NightRules.AREA);
        // Not in the list, no longer over the place, or nobody can say.
        for (JSONObject[] list : new JSONObject[][] {{}, {trimmed}, {shapeless}}) {
            Night night = new Night();
            night.check(NOW, NOW - MINUTE, tornado("NEW", ends));
            long first = NOW + MINUTE;
            // The same list again, however late, and one a little newer aren't a second one. Nor is one without a time.
            for (long changed : new long[] {first, first, first + MINUTE / 2, IsoTime.NONE, NOW - MINUTE}) {
                night.check(NOW + 3 * MINUTE, changed, list);
                assertEquals(1, night.ringing.length());
            }
            night.check(NOW + 3 * MINUTE, first + MINUTE, list);
            assertEquals(0, night.ringing.length());
            // There again: it rings again. Not once somebody is awake.
            night.check(NOW + 4 * MINUTE, NOW + 4 * MINUTE, tornado("CON", ends));
            assertEquals(2, night.rang);
            night.awake();
            for (int i = 5; i < 8; i++) night.check(NOW + i * MINUTE, NOW + i * MINUTE, list);
            night.check(NOW + 8 * MINUTE, NOW + 8 * MINUTE, tornado("CON", ends));
            assertEquals(2, night.rang);
        }
    }

    @Test
    public void ringsThroughTheGapBetweenTwoMessages() throws Exception {
        String ends = "2026-05-19T02:45:00-05:00";
        Night night = new Night();
        night.check(NOW, NOW - MINUTE, tornado("NEW", ends));
        String before = night.ringing.toString();
        night.check(NOW + MINUTE, NOW + MINUTE);
        // That it's missing is noted, but the alarm isn't put up again for it, which would interrupt it.
        assertFalse(before.equals(night.ringing.toString()));
        assertTrue(NightRules.alike(new JSONArray(before), night.ringing));
        night.check(NOW + 2 * MINUTE, NOW + 2 * MINUTE, tornado("CON", ends));
        // Listed since: it counts anew.
        night.check(NOW + 3 * MINUTE, NOW + 3 * MINUTE);
        assertEquals(1, night.ringing.length());
        assertEquals(1, night.rang);
        // What it says did change here.
        night.check(NOW + 3 * MINUTE, NOW + 3 * MINUTE, tornado("EXT", "2026-05-19T03:15:00-05:00"));
        assertFalse(NightRules.alike(new JSONArray(before), night.ringing));
    }

    @Test
    public void goesOnWhateverAnOlderListOrMessageOrAnotherPlaceSays() throws Exception {
        String ends = "2026-05-19T02:45:00-05:00";
        Night night = new Night();
        night.check(NOW, NOW - MINUTE, tornado("NEW", ends));
        // One of the NWS's servers can be behind.
        night.check(NOW + MINUTE, NOW - MINUTE);
        night.check(NOW + 3 * MINUTE, NOW - MINUTE / 2);
        assertEquals(1, night.ringing.length());
        for (int i = 1; i < 4; i++) assertEquals(1, NightRules.left(night.ringing, place(CABIN, "Cabin", 35.5, -92.5), new ArrayList<>(), night.told, false, NOW, NOW, NOW + i * MINUTE).length());
        for (int i = 1; i < 4; i++) night.check(NOW + i * MINUTE, NOW + i * MINUTE, tornado("NEW", ends).put("sent", "2026-05-19T02:05:00-05:00").put(NightRules.AREA, square(-99.2)));
        assertEquals(1, night.ringing.length());
    }

    @Test
    public void ringsOnceForOneWarningAtSeveralPlaces() throws Exception {
        String ends = "2026-05-19T02:45:00-05:00";
        Night night = new Night();
        night.places.add(place(MUM, "Mum", 35.6, -97.3));
        night.places.add(place(CABIN, "Cabin", 35.5, -92.5));
        // The other place in the outline is in it before its own answer is there.
        night.check(NOW, NOW - MINUTE, tornado("NEW", ends));
        assertEquals("Tornado Warning: Home, Mum", night.title(NOW));
        assertEquals("Until 2:45 AM. Go to a basement or an inside room on the lowest floor of a sturdy building. Stay away from windows.", night.text(NOW));
        night.awake();
        night.check(MUM, NOW + MINUTE, NOW, tornado("NEW", ends));
        night.check(CABIN, NOW + MINUTE, NOW);
        // A place saved since then, in the same outline.
        night.places.add(place("shop", "Shop", 35.2, -97.8));
        night.check("shop", NOW + 2 * MINUTE, NOW + 2 * MINUTE, tornado("CON", ends));
        assertEquals(1, night.rang);
        assertEquals(0, night.ringing.length());
        // Worse, it rings for each of them again, once.
        JSONObject worse = tagged(tornado("CON", ends), "tornadoDamageThreat", "CATASTROPHIC");
        for (String place : new String[] {MUM, HOME, "shop"}) night.check(place, NOW + 3 * MINUTE, NOW + 3 * MINUTE, worse);
        assertEquals(2, night.rang);
        assertTrue(night.title(NOW), night.title(NOW).startsWith("Tornado Emergency: ") && night.ringing.length() == 3);
        // Somewhere it hasn't been yet, it rings.
        night.awake();
        night.check(CABIN, NOW + 4 * MINUTE, NOW + 4 * MINUTE, tornado("CON", ends).put(NightRules.AREA, square(-93)));
        assertEquals("Tornado Warning: Cabin", night.title(NOW));
    }

    @Test
    public void ringsWhenTheOutlineGrowsOverThePlace() throws Exception {
        String ends = "2026-05-19T02:45:00-05:00";
        Night night = new Night();
        night.check(NOW, NOW, tornado("NEW", ends).put(NightRules.AREA, square(-99.2)));
        assertEquals(0, night.rang);
        for (int i = 1; i < 4; i++) night.check(NOW + i * MINUTE, NOW + i * MINUTE, tornado("CON", ends));
        assertEquals(1, night.rang);
    }

    @Test
    public void ringsForSavedPlacesOnly() throws Exception {
        JSONObject cfg = new JSONObject().put("places", new JSONArray().put(place("current", "Moore", 35.5, -97.5)).put(place(HOME, "Home", 35.5, -90.5)).put(new JSONObject().put("id", "x").put("name", "Nowhere"))
                // The town on the screen, for whom that is watched too: nobody is woken for one they looked at.
                .put(place("looking:35.500,-91.500", "Looked at", 35.5, -91.5)));
        List<JSONObject> saved = NightRules.saved(cfg);
        assertEquals(1, saved.size());
        assertEquals("Home", saved.get(0).getString("name"));
        Night night = new Night();
        night.check("current", NOW, NOW, tornado("NEW", "2026-05-19T02:45:00-05:00"));
        assertEquals(0, night.rang);
        assertEquals(0, NightRules.saved(new JSONObject()).size());
    }

    @Test
    public void staysQuietForWhatWasToldBeforeItWasSwitchedOn() throws Exception {
        String ends = "2026-05-19T02:45:00-05:00";
        Night night = new Night();
        night.on = false;
        night.check(NOW, NOW, tornado("NEW", ends));
        night.on = true;
        night.check(NOW + MINUTE, NOW + MINUTE, tornado("CON", ends));
        assertEquals(0, night.rang);
        night.check(NOW + 2 * MINUTE, NOW + 2 * MINUTE, tagged(tornado("CON", ends), "tornadoDetection", "OBSERVED"));
        assertEquals(1, night.rang);
    }

    @Test
    public void ringsAgainAfterARestart() throws Exception {
        String ends = "2026-05-19T02:45:00-05:00";
        Night night = new Night();
        night.check(NOW, NOW, tornado("NEW", ends));
        // As NightAlarm does it when the phone has started anew.
        NightRules.again(night.known, night.ringing, NOW);
        night.awake();
        night.check(NOW + 2 * MINUTE, NOW + 2 * MINUTE, tornado("CON", ends));
        assertEquals(1, night.ringing.length());
        assertEquals(2, night.rang);
    }

    @Test
    public void forgetsWarningsTwoDaysAfterTheirEnd() throws Exception {
        Night night = new Night();
        night.check(NOW, NOW, tornado("NEW", "2026-05-19T02:45:00-05:00"));
        NightRules.forget(night.known, NOW + 47 * 60 * MINUTE);
        assertEquals(2, night.known.length());
        NightRules.forget(night.known, NOW + 49 * 60 * MINUTE);
        assertEquals(0, night.known.length());
    }

    @Test
    public void isTheSameAfterACheckThatChangesNothing() throws Exception {
        Night night = new Night();
        String ends = "2026-05-19T02:45:00-05:00";
        night.check(NOW, NOW - MINUTE, tornado("NEW", ends));
        String before = night.ringing.toString();
        // The phone's clock and the one the warning is judged by are read a moment apart, which would ring it anew each time.
        long now = NOW + 2 * MINUTE;
        List<JSONObject> all = Arrays.asList(tornado("CON", ends));
        JSONArray left = NightRules.left(night.ringing, night.places.get(0), all, night.told, false, now, now + 900, now);
        assertEquals(before, left.toString());
    }

    @Test
    public void ringsOnceForTwoWarnings() throws Exception {
        Night night = new Night();
        night.check(NOW, NOW, tornado("NEW", "2026-05-19T02:45:00-05:00"), tagged(flood("NEW", "2026-05-19T04:00:00-05:00"), "flashFloodDamageThreat", "CATASTROPHIC"));
        assertEquals(1, night.rang);
        List<NightRules.Part> parts = night.parts(NOW);
        assertEquals(1, parts.size());
        // The worst first, whatever the order they're listed in.
        assertEquals(Arrays.asList("Tornado Warning", "Flash Flood Emergency"), parts.get(0).warnings);
        assertEquals("Tornado Warning, Flash Flood Emergency: Home", night.title(NOW));
        // One line that fits both, and no basement. It comes before the second warning.
        assertEquals("Shelter in an inside room on the lowest floor that stays dry, not in a basement that can flood.", parts.get(0).advice);
        assertEquals("Tornado Warning, Home: Until 2:45 AM.\n" + parts.get(0).advice + "\nFlash Flood Emergency, Home: Until 4 AM.", night.text(NOW));

        // Another one at another place: its own advice, and the title names one with its own place only.
        night.places.add(place(CABIN, "Cabin", 35.5, -92.5));
        JSONObject wind = warning("Extreme Wind Warning", "/O.NEW.KOUN.EW.W.0001.260519T0714Z-260519T0900Z/", "2026-05-19T03:30:00-05:00").put(NightRules.AREA, square(-93));
        night.check(CABIN, NOW + MINUTE, NOW + MINUTE, wind);
        assertEquals(2, night.rang);
        parts = night.parts(NOW);
        assertEquals(2, parts.size());
        assertEquals("Tornado Warning, Flash Flood Emergency: Home (and 1 more)", night.title(NOW));
        assertEquals("Tornado Warning, Flash Flood Emergency: Home (y 1 más)", NightRules.title(parts, true));
        assertTrue(parts.get(1).advice.startsWith("Take shelter right away in the inside part"));

        // The one that's over by then goes, and what's left is sorted anew.
        long later = IsoTime.parse("2026-05-19T03:00:00-05:00");
        JSONArray left = NightRules.on(night.ringing, later);
        assertEquals(2, left.length());
        assertEquals("Extreme Wind Warning: Cabin (and 1 more)", NightRules.title(NightRules.parts(left, later, false, false), false));
    }

    @Test
    public void sendsNobodyToABasementThatFloods() throws Exception {
        String ends = "2026-05-19T04:00:00-05:00";
        String basement = "Go to a basement";
        // Our server's message has only the tornado warning, and says nothing about floods.
        Night night = new Night();
        night.message(HOME, NOW, tornado("NEW", ends));
        assertEquals("Until 4 AM. Shelter in an inside room on the lowest floor that stays dry, not in a basement that can flood.", night.text(NOW));
        // An older list doesn't settle it. A newer one does.
        night.check(NOW + MINUTE, NOW - MINUTE, tornado("NEW", ends));
        assertFalse(night.text(NOW).contains(basement));
        night.check(NOW + MINUTE, NOW + MINUTE, tornado("NEW", ends));
        assertTrue(night.text(NOW).contains(basement));
        // A flash flood warning comes, whether or not the person wants to be told about those.
        night.check(NOW + 2 * MINUTE, NOW + 2 * MINUTE, tornado("CON", ends), flood("NEW", ends));
        assertFalse(night.text(NOW).contains(basement));
        // Nor where the sea comes in.
        Night coast = new Night();
        coast.check(NOW, NOW, tornado("NEW", ends), new JSONObject().put("event", "Storm Surge Warning").put("sent", "2026-05-19T01:00:00-05:00").put("expires", ends));
        assertTrue(coast.text(NOW).contains("lowest floor that stays dry"));
        assertEquals(1, night.rang);
        // Only an older list knows of one.
        night = new Night();
        night.check(NOW, NOW, tornado("NEW", ends));
        assertTrue(night.text(NOW).contains(basement));
        night.check(NOW + MINUTE, NOW - MINUTE, flood("NEW", ends));
        assertFalse(night.text(NOW).contains(basement));
    }

    @Test
    public void ringsFiveMinutesOrUntilTheWarningIsOver() throws Exception {
        Night night = new Night();
        night.check(NOW, NOW, tornado("NEW", "2026-05-19T02:45:00-05:00"));
        assertEquals(NOW + 5 * MINUTE, NightRules.until(night.ringing, NOW));
        Night shortly = new Night();
        shortly.check(NOW, NOW, tornado("NEW", "2026-05-19T02:18:00-05:00"));
        assertEquals(NOW + 3 * MINUTE, NightRules.until(shortly.ringing, NOW));
        assertEquals(1, NightRules.on(shortly.ringing, NOW + 2 * MINUTE).length());
        assertEquals(0, NightRules.on(shortly.ringing, NOW + 3 * MINUTE).length());
    }

    private static List<JSONObject> due(List<JSONObject> alerts, boolean es, long now, long at) throws JSONException {
        Collection<WarningRules.News> news = WarningRules.newsFor(new JSONObject(), new JSONObject(), alerts, HOME, now);
        return NightRules.due(new JSONObject(), news, alerts, new JSONObject(), HOME, Arrays.asList(place(HOME, es ? "Casa" : "Home", 35.5, -97.5)), false, es, now, at);
    }

    @Test
    public void endsByThePhonesClock() throws Exception {
        // It's an hour fast.
        long phone = NOW + 60 * MINUTE;
        List<JSONObject> alerts = Arrays.asList(tornado("NEW", "2026-05-19T02:18:00-05:00"));
        JSONArray ringing = NightRules.add(new JSONArray(), due(alerts, false, NOW, phone), phone);
        assertEquals(phone + 3 * MINUTE, NightRules.until(ringing, phone));
        assertTrue(NightRules.text(NightRules.parts(ringing, phone, false, false)).startsWith("Until 2:18 AM."));
    }

    @Test
    public void saysItInSpanish() throws Exception {
        List<JSONObject> alerts = Arrays.asList(tagged(tornado("NEW", "2026-05-19T02:45:00-05:00"), "tornadoDetection", "OBSERVED"));
        List<NightRules.Part> parts = NightRules.parts(NightRules.add(new JSONArray(), due(alerts, true, NOW, NOW), NOW), NOW, true, false);
        assertEquals("Aviso de tornado: Casa", NightRules.title(parts, true));
        assertEquals("Hasta las 2:45 a. m. Tornado observado. Ve a un sótano o a un cuarto interior en el piso más bajo de un edificio sólido. Aléjate de las ventanas.", NightRules.text(parts));
    }

    @Test
    public void aTestSaysSo() {
        for (boolean es : new boolean[] {false, true}) {
            String all = NightRules.testTitle(es) + " " + NightRules.testText(es);
            assertTrue(all, all.startsWith(es ? "PRUEBA, no es un aviso" : "TEST, not a warning"));
            assertFalse(all, all.matches("(?i).*tornado.*"));
        }
    }

    @Test
    public void neverSaysThatAnybodyIsSafe() throws Exception {
        for (boolean es : new boolean[] {false, true}) {
            // "": nobody knows why.
            for (String why : new String[] {"time", "ended", ""}) {
                String says = NightRules.stopped(why, false, es);
                assertFalse(says, says.isEmpty());
                assertFalse(says, says.matches("(?i).*(\\bsafe\\b|all clear|a salvo|segur|peligro).*"));
            }
            assertEquals("", NightRules.stopped("awake", false, es));
            assertTrue(NightRules.stopped("", false, es).contains(es ? "puede seguir vigente" : "can still be on"));
        }
    }

    @Test
    public void knowsALowVolume() {
        // Most phones go from 1 to 7 or 15 or so; some have more steps.
        assertEquals("volume", NightRules.volume(1, 1, 7));
        assertEquals("volume", NightRules.volume(0, 0, 7));
        assertEquals("volumeLow", NightRules.volume(3, 1, 7));
        assertEquals("", NightRules.volume(4, 1, 7));
        assertEquals("", NightRules.volume(16, 1, 16));
    }
}
