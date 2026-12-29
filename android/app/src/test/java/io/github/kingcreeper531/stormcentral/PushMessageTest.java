package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.util.Collection;
import java.util.Collections;
import java.util.Random;

/** What the phone makes of a message, against the National Weather Service's own that our server made it from. */
public class PushMessageTest {

    private static final String[] PARTS = {"v", "t", "k", "i", "e", "s", "x", "d", "f", "h", "at", "g"};

    private static JSONObject tornado(ForPhones phone) throws JSONException {
        return new JSONObject(phone.list.getJSONArray("warnings").getJSONObject(0).getString("text"));
    }

    private static Collection<WarningRules.News> tell(JSONObject told, JSONObject levels, JSONObject warning, long now) throws JSONException {
        Collection<WarningRules.News> news = WarningRules.newsFor(told, levels, Collections.singletonList(warning), "home", now);
        for (WarningRules.News n : news) WarningRules.remember(told, levels, n);
        return news;
    }

    @Test
    public void tellsTheSameAsTheRegularCheck() throws Exception {
        ForPhones phone = new ForPhones();
        JSONArray all = phone.list.getJSONArray("warnings");
        int read = 0;
        for (int i = 0; i < all.length(); i++) {
            JSONObject w = all.getJSONObject(i);
            String name = w.getString("name");
            JSONObject listed = w.getJSONObject("from").getJSONObject("properties");
            listed.put(NightRules.AREA, w.getJSONObject("from").optJSONObject("geometry"));
            PushMessage m = PushMessage.read(phone.open(ForPhones.bytes(w.getString("sealed"))));
            if (new JSONObject(w.getString("text")).has("p")) {
                assertEquals(name, PushMessage.Kind.LOOK, m.kind);
                continue;
            }
            read++;
            assertEquals(name, PushMessage.Kind.WARNING, m.kind);
            assertEquals(name, w.getLong("at"), m.at);
            long now = m.at;
            m.warning.put(NightRules.AREA, m.area());

            // Whichever comes first, it's one warning, told once, as dangerous and until the same time.
            for (JSONObject[] order : new JSONObject[][] {{listed, m.warning}, {m.warning, listed}}) {
                JSONObject told = new JSONObject();
                JSONObject levels = new JSONObject();
                Collection<WarningRules.News> first = tell(told, levels, order[0], now);
                assertEquals(name, 1, first.size());
                WarningRules.News n = first.iterator().next();
                assertEquals(name, new JSONObject(w.getString("text")).getString("k"), n.event);
                assertEquals(name, WarningRules.dangerLevel(listed), n.level, 0);
                assertEquals(name + ", told twice", 0, tell(told, levels, order[1], now + 60_000).size());
            }

            for (String key : new String[] {"id", "event"}) assertEquals(name, listed.optString(key), m.warning.optString(key));
            assertEquals(name, WarningRules.endOf(listed), WarningRules.endOf(m.warning));
            assertEquals(name, WarningRules.inEffect(listed, now), WarningRules.inEffect(m.warning, now));
            assertEquals(name, WarningRules.tornadoEmergency(listed), WarningRules.tornadoEmergency(m.warning));
            assertEquals(name, WarningRules.floodEmergency(listed), WarningRules.floodEmergency(m.warning));
            // As grave for the widget, though a message doesn't say the severity. (A made-up tornado here is Severe and a made-up winter storm Extreme, which the weather service's never are.)
            boolean odd = "Tornado Warning".equals(listed.optString("event")) && "Severe".equals(listed.optString("severity")) || "Winter Storm Warning".equals(listed.optString("event")) && "Extreme".equals(listed.optString("severity"));
            if (WidgetWarning.RANKS.containsKey(listed.optString("event")) && !odd) assertEquals(name, WidgetWarning.rank(listed, now), WidgetWarning.rank(m.warning, now), 0);
            // The alarm rings for the same, by the same name.
            assertEquals(name, NightRules.kind(listed), NightRules.kind(m.warning));
            // The same words, by the place's clock and not the phone's.
            for (boolean es : new boolean[] {false, true}) assertEquals(name, WarningText.body(listed, Collections.singletonList(listed), now, PlaceClock.written(WarningRules.endText(listed)), es, es), WarningText.body(m.warning, Collections.singletonList(m.warning), now, PlaceClock.written(WarningRules.endText(m.warning)), es, es));
            for (String words : new String[] {"PARTICULARLY DANGEROUS SITUATION", "UNTIL FURTHER NOTICE"}) {
                assertEquals(name + ", " + words, WarningRules.text(listed).contains(words), WarningRules.text(m.warning).contains(words));
            }
            for (String level : new String[] {"warnings", "all"}) {
                JSONObject settings = new JSONObject().put("level", level);
                assertEquals(name, WarningRules.wanted(listed, settings), WarningRules.wanted(m.warning, settings));
            }

            for (String side : new String[] {"covers", "not"}) {
                JSONArray places = w.getJSONArray(side);
                assertTrue(name, places.length() > 0);
                for (int p = 0; p < places.length(); p++) {
                    JSONArray at = places.optJSONArray(p);
                    assertEquals(name, at == null, m.goesByZones());
                    boolean covered = at != null ? m.covers(at.getDouble(0), at.getDouble(1), Collections.<String>emptySet())
                            : m.covers(0, 0, Collections.singleton(places.getString(p)));
                    assertEquals(name + " " + places.get(p), "covers".equals(side), covered);
                    if (at != null) assertEquals(name + " " + places.get(p), NightRules.level(listed, at.getDouble(0), at.getDouble(1)), NightRules.level(m.warning, at.getDouble(0), at.getDouble(1)), 0);
                }
            }
        }
        assertTrue("only " + read, read > 7);
    }

    @Test
    public void takesNothingOnTrust() throws Exception {
        ForPhones phone = new ForPhones();
        assertEquals(PushMessage.Kind.WARNING, PushMessage.read(tornado(phone).toString()).kind);
        // With any part missing or of another kind it only says "look".
        Object[] wrong = {JSONObject.NULL, true, "", "\u0007", -1, 1e300, "9", new JSONArray(), new JSONObject(), new JSONArray().put(new JSONArray()), new JSONArray().put(new JSONArray().put("a").put(1).put(2).put(3).put(4).put(5))};
        for (String part : PARTS) {
            JSONObject without = tornado(phone);
            without.remove(part);
            assertEquals("without " + part, PushMessage.Kind.LOOK, PushMessage.read(without.toString()).kind);
            for (Object value : wrong) {
                // The one that may be empty.
                if ("h".equals(part) && value instanceof String && !"\u0007".equals(value)) continue;
                if (value.equals("9") && (part.equals("i") || part.equals("e"))) continue;
                assertEquals(part + " " + value, PushMessage.Kind.LOOK, PushMessage.read(tornado(phone).put(part, value).toString()).kind);
            }
        }
        for (String text : new String[] {"", "null", "[]", "7", "{", "{}", "{\"v\":1}", "{\"v\":2,\"t\":\"test\",\"at\":1797760805000}", "{\"v\":1,\"t\":\"new\",\"at\":1797760805000}"}) {
            assertEquals(text, PushMessage.Kind.LOOK, PushMessage.read(text).kind);
        }
        StringBuilder deep = new StringBuilder();
        for (int i = 0; i < 200_000; i++) deep.append('[');
        assertEquals(PushMessage.Kind.LOOK, PushMessage.read(deep.toString()).kind);
    }

    @Test
    public void refusesWhatDoesNotAddUp() throws Exception {
        ForPhones phone = new ForPhones();
        JSONObject[] odd = {
                // More, or less, dangerous than its words.
                tornado(phone).put("d", 3), tornado(phone).put("d", 0).put("f", 1), tornado(phone).put("d", 1).put("f", 4),
                tornado(phone).put("k", "2027.KTAE.TO.W.0066"), tornado(phone).put("k", "2026.KTAE.TO.W.0000"), tornado(phone).put("k", "2026.KTAE.TO.W.66"),
                // Two areas, none, half an outline, off the Earth.
                tornado(phone).put("z", new JSONArray().put("FLC001")), tornado(phone).put("g", new JSONArray()), tornado(phone).put("g", new JSONArray("[[1,2,3,4,5]]")),
                tornado(phone).put("g", new JSONArray("[[1,2,3,4]]")), tornado(phone).put("g", new JSONArray("[[91,2,3,4,5,6]]")),
                tornado(phone).put("s", 1.5), tornado(phone).put("x", 1797283920000L), tornado(phone).put("f", 1024),
                tornado(phone).put("d", 0.25), tornado(phone).put("u", 7200), tornado(phone).put("u", "-06:00"),
        };
        for (JSONObject o : odd) assertEquals(o.toString(), PushMessage.Kind.LOOK, PushMessage.read(o.toString()).kind);
        JSONObject zones = tornado(phone);
        zones.remove("g");
        assertEquals(PushMessage.Kind.LOOK, PushMessage.read(zones.put("z", new JSONArray()).toString()).kind);
        assertEquals(PushMessage.Kind.LOOK, PushMessage.read(zones.put("z", new JSONArray().put("fire/FLZ001")).toString()).kind);
        assertEquals(PushMessage.Kind.WARNING, PushMessage.read(zones.put("z", new JSONArray().put("FLC001")).toString()).kind);
    }

    /** Whatever gets this far has our server's encryption on it. Still, nothing in it may bring the app down. */
    @Test
    public void neverFails() throws Exception {
        ForPhones phone = new ForPhones();
        String text = tornado(phone).toString();
        Random random = new Random(2);
        for (int i = 0; i < 5_000; i++) {
            StringBuilder s = new StringBuilder(text);
            for (int n = 1 + random.nextInt(4); n > 0; n--) s.setCharAt(random.nextInt(s.length()), (char) (32 + random.nextInt(95)));
            PushMessage m = PushMessage.read(s.toString());
            if (m.kind == PushMessage.Kind.WARNING) tell(new JSONObject(), new JSONObject(), m.warning, m.at);
            m.covers(31.3, -86, Collections.<String>emptySet());
        }
    }

    @Test
    public void knowsAHoleAndTheDateLine() throws Exception {
        double[][] rings = PushMessage.outline(new JSONObject("{\"type\":\"Polygon\",\"coordinates\":[[[179,51],[-179,51],[-179,52],[179,52],[179,51]],[[179.8,51.4],[-179.8,51.4],[-179.8,51.6],[179.8,51.6],[179.8,51.4]]]}"));
        assertTrue(PushMessage.within(rings, 51.5, 179.5) && PushMessage.within(rings, 51.5, -179.5));
        assertFalse(PushMessage.within(rings, 51.5, 180) || PushMessage.within(rings, 51.5, -180) || PushMessage.within(rings, 51.5, 178) || PushMessage.within(rings, 51.5, 0));
        assertEquals(2, PushMessage.outline(new JSONObject("{\"type\":\"MultiPolygon\",\"coordinates\":[[[[0,0],[1,0],[1,1],[0,0]]],[[[5,5],[6,5],[6,6],[5,5]]]]}")).length);
    }

    @Test
    public void isLateAfterFiveMinutes() throws Exception {
        PushMessage m = PushMessage.read(tornado(new ForPhones()).toString());
        assertEquals(PushMessage.Kind.WARNING, m.kind);
        assertFalse(m.late(m.at - 3_600_000L) || m.late(m.at) || m.late(m.at + 300_000L));
        assertTrue(m.late(m.at + 300_001L) && m.late(m.at + 3_600_000L));
    }

    @Test
    public void asksForTheSquaresAndGroupsOurServerKnows() throws Exception {
        JSONArray squares = new ForPhones().list.getJSONArray("squares");
        for (int i = 0; i < squares.length(); i++) assertEquals(squares.getJSONArray(i).getString(2), PushMessage.square(squares.getJSONArray(i).getDouble(0), squares.getJSONArray(i).getDouble(1)));
        assertEquals(511, PushMessage.kinds(new JSONObject()));
        assertEquals(511 - 1 - 32, PushMessage.kinds(new JSONObject("{\"categories\":{\"tornado\":false,\"heat\":false,\"fire\":true}}")));
    }
}
