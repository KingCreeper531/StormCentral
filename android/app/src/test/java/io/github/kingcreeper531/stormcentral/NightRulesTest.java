package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** What the alarm for tornado warnings rings for, how long, and what it says. */
public class NightRulesTest {

    private static final long MINUTE = 60_000L;
    /** 2:15 AM in Oklahoma. */
    private static final long NOW = IsoTime.parse("2026-05-19T02:15:00-05:00");
    private static final String HOME = "home";

    private static JSONObject warning(String event, String vtec, String ends) throws JSONException {
        return new JSONObject().put("event", event).put("id", "urn:" + vtec).put("sent", "2026-05-19T02:14:00-05:00").put("onset", "2026-05-19T02:14:00-05:00")
                .put("expires", ends).put("ends", ends).put("headline", event + " issued").put(NightRules.INSIDE, true)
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

    /** A place that's checked again and again, as AlertsWorker does it. */
    private static final class Night {
        final JSONObject told = new JSONObject();
        final JSONObject levels = new JSONObject();
        JSONArray ringing = new JSONArray();
        /** How often it began to ring. */
        int rang;

        void check(long now, long changed, JSONObject... listed) throws JSONException {
            List<JSONObject> all = Arrays.asList(listed);
            List<JSONObject> on = new ArrayList<>();
            for (JSONObject props : all) if (WarningRules.inEffect(props, now)) on.add(props);
            List<JSONObject> items = new ArrayList<>();
            for (WarningRules.News n : WarningRules.newsFor(told, levels, on, HOME, now)) {
                if (NightRules.rings(n.props)) items.add(NightRules.item(n, "Home", NightRules.flood(all, now) || NightRules.floodTold(told, HOME, now), false, now, now));
                WarningRules.remember(told, levels, n);
            }
            if (!items.isEmpty()) {
                ringing = NightRules.add(ringing, items, now);
                rang++;
            }
            ringing = NightRules.left(ringing, HOME, WarningRules.sinceTold(told, levels, all, HOME, now), NightRules.flood(all, now), false, now, now, changed);
        }

        String title(long now) {
            List<NightRules.Part> parts = NightRules.parts(ringing, now, false, false);
            return parts.isEmpty() ? "" : NightRules.title(parts);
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
        assertTrue(NightRules.rings(tornado("NEW", ends)));
        assertFalse(NightRules.rings(tornado("NEW", ends).put(NightRules.INSIDE, false)));
        JSONObject unknown = tornado("NEW", ends);
        unknown.remove(NightRules.INSIDE);
        assertFalse(NightRules.rings(unknown));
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
        assertTrue(NightRules.text(NightRules.parts(night.ringing, now, false, false)).startsWith("Until 3:15 AM."));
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
    public void stopsWhenTheWarningLeavesThePlace() throws Exception {
        String ends = "2026-05-19T02:45:00-05:00";
        for (String how : new String[] {"trimmed", "not listed", "cancelled"}) {
            Night night = new Night();
            night.check(NOW, NOW - MINUTE, tornado("NEW", ends));
            long now = NOW + 2 * MINUTE;
            if (how.equals("trimmed")) night.check(now, now, tornado("CON", ends).put(NightRules.INSIDE, false));
            else if (how.equals("not listed")) night.check(now, now);
            else night.check(now, now, tornado("CAN", ends));
            assertEquals(how, 0, night.ringing.length());
        }
        // A list from before it began to ring says nothing about it: one of the NWS's servers can be behind.
        Night night = new Night();
        night.check(NOW, NOW - MINUTE, tornado("NEW", ends));
        night.check(NOW + MINUTE, NOW - MINUTE);
        assertEquals(1, night.ringing.length());
        // Another place's check says nothing about this one.
        assertEquals(1, NightRules.left(night.ringing, "cabin", new ArrayList<>(), false, false, NOW, NOW, NOW + MINUTE).length());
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
        JSONArray left = NightRules.left(night.ringing, HOME, WarningRules.sinceTold(night.told, night.levels, all, HOME, now), false, false, now, now + 900, now);
        assertEquals(before, left.toString());
    }

    @Test
    public void ringsOnceForTwoWarnings() throws Exception {
        Night night = new Night();
        night.check(NOW, NOW, tornado("NEW", "2026-05-19T02:45:00-05:00"), tagged(flood("NEW", "2026-05-19T04:00:00-05:00"), "flashFloodDamageThreat", "CATASTROPHIC"));
        assertEquals(1, night.rang);
        List<NightRules.Part> parts = NightRules.parts(night.ringing, NOW, false, false);
        assertEquals(1, parts.size());
        assertEquals(2, parts.get(0).warnings.size());
        assertTrue(parts.get(0).warnings.containsAll(Arrays.asList("Tornado Warning", "Flash Flood Emergency")));
        // One line that fits both, and no basement.
        assertEquals("Shelter in an inside room on the lowest floor that stays dry, not in a basement that can flood.", parts.get(0).advice);
        String text = NightRules.text(parts);
        assertTrue(text, text.contains("Tornado Warning, Home: Until 2:45 AM.") && text.contains("Flash Flood Emergency, Home: Until 4:00 AM."));

        // At another place: its own advice.
        WarningRules.News n = WarningRules.newsFor(new JSONObject(), new JSONObject(), Arrays.asList(warning("Extreme Wind Warning", "/O.NEW.KOUN.EW.W.0001.260519T0714Z-260519T0900Z/", "2026-05-19T03:30:00-05:00")), "cabin", NOW).iterator().next();
        JSONArray both = NightRules.add(night.ringing, Arrays.asList(NightRules.item(n, "Cabin", false, false, NOW, NOW)), NOW);
        parts = NightRules.parts(both, NOW, false, false);
        assertEquals(2, parts.size());
        assertTrue(NightRules.title(parts), NightRules.title(parts).endsWith(": Home, Cabin"));
        assertTrue(parts.get(1).advice.startsWith("Take shelter right away in the inside part"));

        // The same one again takes its own place, and the one that's over by then goes.
        long later = IsoTime.parse("2026-05-19T03:00:00-05:00");
        both = NightRules.add(both, Arrays.asList(NightRules.item(n, "Cabin", false, false, later, later)), later);
        assertEquals("Flash Flood Emergency, Extreme Wind Warning: Home, Cabin", NightRules.title(NightRules.parts(both, later, false, false)));
        assertEquals(2, both.length());
    }

    @Test
    public void sendsNobodyToABasementThatFloods() throws Exception {
        String ends = "2026-05-19T04:00:00-05:00";
        Night night = new Night();
        // An ordinary flash flood warning, told about earlier. Our server's message has only the tornado warning.
        night.check(NOW - 30 * MINUTE, NOW, flood("NEW", ends).put("onset", "2026-05-19T01:14:00-05:00"));
        assertEquals(0, night.rang);
        assertTrue(NightRules.floodTold(night.told, HOME, NOW));
        assertFalse(NightRules.floodTold(night.told, "cabin", NOW));
        assertFalse(NightRules.floodTold(night.told, HOME, IsoTime.parse(ends)));
        WarningRules.News n = WarningRules.newsFor(night.told, night.levels, Arrays.asList(tornado("NEW", ends)), HOME, NOW).iterator().next();
        JSONArray ringing = NightRules.add(new JSONArray(), Arrays.asList(NightRules.item(n, "Home", NightRules.floodTold(night.told, HOME, NOW), false, NOW, NOW)), NOW);
        assertFalse(NightRules.text(NightRules.parts(ringing, NOW, false, false)).contains("Go to a basement"));
        // The other way round: the check afterwards finds one that wasn't told about.
        ringing = NightRules.add(new JSONArray(), Arrays.asList(NightRules.item(n, "Home", false, false, NOW, NOW)), NOW);
        assertTrue(NightRules.text(NightRules.parts(ringing, NOW, false, false)).contains("Go to a basement"));
        WarningRules.remember(night.told, night.levels, n);
        List<JSONObject> all = Arrays.asList(tornado("NEW", ends), flood("CON", ends));
        ringing = NightRules.left(ringing, HOME, WarningRules.sinceTold(night.told, night.levels, all, HOME, NOW + MINUTE), NightRules.flood(all, NOW + MINUTE), false, NOW + MINUTE, NOW + MINUTE, NOW + MINUTE);
        assertFalse(NightRules.text(NightRules.parts(ringing, NOW, false, false)).contains("Go to a basement"));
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

    @Test
    public void endsByThePhonesClock() throws Exception {
        // It's an hour fast.
        long phone = NOW + 60 * MINUTE;
        WarningRules.News n = WarningRules.newsFor(new JSONObject(), new JSONObject(), Arrays.asList(tornado("NEW", "2026-05-19T02:18:00-05:00")), HOME, NOW).iterator().next();
        JSONArray ringing = new JSONArray().put(NightRules.item(n, "Home", false, false, NOW, phone));
        assertEquals(phone + 3 * MINUTE, NightRules.until(ringing, phone));
        assertTrue(NightRules.text(NightRules.parts(ringing, phone, false, false)).startsWith("Until 2:18 AM."));
    }

    @Test
    public void saysItInSpanish() throws Exception {
        WarningRules.News n = WarningRules.newsFor(new JSONObject(), new JSONObject(), Arrays.asList(tagged(tornado("NEW", "2026-05-19T02:45:00-05:00"), "tornadoDetection", "OBSERVED")), HOME, NOW).iterator().next();
        List<NightRules.Part> parts = NightRules.parts(new JSONArray().put(NightRules.item(n, "Casa", false, true, NOW, NOW)), NOW, true, false);
        assertEquals("Aviso de tornado: Casa", NightRules.title(parts));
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
            for (String why : new String[] {"time", "ended"}) {
                String says = NightRules.stopped(why, false, es);
                assertFalse(says, says.isEmpty());
                assertFalse(says, says.matches("(?i).*(\\bsafe\\b|all clear|a salvo|segur|peligro).*"));
            }
            assertEquals("", NightRules.stopped("awake", false, es));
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
