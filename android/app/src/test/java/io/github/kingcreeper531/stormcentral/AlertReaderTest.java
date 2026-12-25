package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;

/** Messages with fields missing, empty or of another kind: the same cases as the page's (src/lib/alert-reader.test.ts). */
public class AlertReaderTest {

    private static final long NOW = IsoTime.parse("2026-05-20T22:10:00Z");
    private static final double LAT = 35.25, LON = -97.45;

    private static JSONObject checks() throws Exception {
        File dir = new File("").getAbsoluteFile();
        while (dir != null && !new File(dir, "src/lib/alerting/reader-checks.json").exists()) dir = dir.getParentFile();
        return new JSONObject(new String(Files.readAllBytes(new File(dir, "src/lib/alerting/reader-checks.json").toPath()), StandardCharsets.UTF_8));
    }

    private static JSONObject message(JSONObject file, JSONObject set) throws Exception {
        JSONObject f = new JSONObject(file.getJSONObject("base").toString());
        for (Iterator<String> it = set.keys(); it.hasNext(); ) {
            String path = it.next();
            JSONObject on = f.getJSONObject("properties");
            String key = path;
            if (path.startsWith("parameters.")) {
                on = on.getJSONObject("parameters");
                key = path.substring(11);
            }
            if ("(gone)".equals(set.get(path))) on.remove(key);
            else on.put(key, set.get(path));
        }
        return f;
    }

    @Test
    public void tellsOfAWarningWithWhatIsLeft() throws Exception {
        JSONObject file = checks();
        JSONArray cases = file.getJSONArray("cases");
        assertTrue(cases.length() > 150);
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            String name = c.getString("name");
            JSONObject props = AlertReader.read(message(file, c.getJSONObject("set")));
            if (c.optBoolean("unreadable")) {
                assertNull(name, props);
                continue;
            }
            assertEquals(name, c.optBoolean("cancelled"), WarningRules.isOver(props, NOW));
            if (c.optBoolean("cancelled")) continue;
            String event = c.getString("event");
            assertEquals(name, event, props.getString("event"));
            assertEquals(name, c.isNull("ends") ? IsoTime.NONE : IsoTime.parse(c.getString("ends")), WarningRules.endOf(props));
            assertEquals(name, c.optBoolean("unknownDanger"), AlertReader.unknownDanger(event));
            assertTrue(name, WarningRules.inEffect(props, NOW));
            if (event.equals("Tornado Warning") || c.optBoolean("unknownDanger")) assertTrue(name, WarningRules.leads(props));
            List<JSONObject> listed = Collections.singletonList(props);
            assertEquals(name, 1, WarningRules.newsFor(new JSONObject(), new JSONObject(), listed, "home", NOW).size());
            for (boolean es : new boolean[] {false, true}) {
                String body = WarningText.body(props, listed, NOW, PlaceClock.written(WarningRules.endText(props)), es, false);
                assertFalse(name + ": " + body, body.matches("(?s).*(null|NaN|Until \\.|Hasta \\.).*"));
            }
            // At night too.
            if (event.equals("Tornado Warning")) assertTrue(name, NightRules.level(props, LAT, LON) >= 0);
        }
    }

    @Test
    public void takesNothingForAMessageThatIsNone() throws Exception {
        for (Object f : new Object[] {null, JSONObject.NULL, 7, "no message", new JSONArray(), new JSONObject(), new JSONObject().put("properties", JSONObject.NULL), new JSONObject().put("properties", new JSONObject().put("event", 3))}) assertNull(AlertReader.read(f));
        assertTrue(AlertReader.notActual(message(checks(), new JSONObject().put("status", "Test"))));
        assertFalse(AlertReader.notActual(message(checks(), new JSONObject())));
        assertFalse(AlertReader.notActual(null));
    }

    @Test
    public void ringsAtThePlaceItIsListedForWithoutItsOutline() throws Exception {
        JSONObject file = checks();
        for (String outline : new String[] {"null", "{}", "{\"type\":\"Polygon\"}", "{\"type\":\"Polygon\",\"coordinates\":[[]]}", "{\"type\":\"Polygon\",\"coordinates\":[[[\"1\",\"2\"],[1,2],[1,3],[1,2]]]}", "{\"type\":\"Point\",\"coordinates\":[1,2]}"}) {
            JSONObject f = message(file, new JSONObject());
            f.put("geometry", outline.equals("null") ? JSONObject.NULL : new JSONObject(outline));
            JSONObject props = AlertReader.read(f);
            assertFalse(outline, props.has(NightRules.AREA));
            NightRules.placeAt(props, LAT, LON);
            assertTrue(outline, NightRules.level(props, LAT, LON) >= 0);
            // Only there.
            assertTrue(outline, NightRules.level(props, 36, LON) < 0);
        }
        JSONObject winter = AlertReader.read(message(file, new JSONObject().put("event", "Winter Storm Warning")));
        winter.remove(NightRules.AREA);
        NightRules.placeAt(winter, LAT, LON);
        assertFalse(winter.has(NightRules.AREA));
    }

    /** The alarm's own words say why it rings there; with its outline they're as ever. */
    @Test
    public void saysWhyItRingsWithoutAnOutline() throws Exception {
        JSONObject file = checks();
        JSONObject home = new JSONObject().put("id", "home").put("name", "Norman").put("lat", LAT).put("lon", LON);
        for (boolean bare : new boolean[] {true, false}) {
            JSONObject f = message(file, new JSONObject());
            if (bare) f.put("geometry", JSONObject.NULL);
            JSONObject props = AlertReader.read(f);
            if (bare) NightRules.placeAt(props, LAT, LON);
            List<JSONObject> listed = Collections.singletonList(props);
            for (boolean es : new boolean[] {false, true}) {
                List<JSONObject> due = NightRules.due(new JSONObject(), WarningRules.newsFor(new JSONObject(), new JSONObject(), listed, "home", NOW), listed, new JSONObject(), "home", Collections.singletonList(home), false, es, NOW, 0);
                assertEquals(1, due.size());
                String says = NightRules.text(NightRules.parts(new JSONArray(due), 0, es, false));
                assertEquals(says, bare, says.contains(es ? "Para tu condado; no se indica la zona exacta." : "For your county; the exact area isn't given."));
            }
        }
    }

    /** Real messages as they come are read as they are. */
    @Test
    public void changesNothingAboutAMessageThatIsWhole() throws Exception {
        String real = System.getProperty("messages");
        List<JSONObject> all = new ArrayList<>();
        all.add(message(checks(), new JSONObject()));
        for (String path : real == null ? new String[0] : real.split(",")) {
            JSONArray features = new JSONObject(new String(Files.readAllBytes(new File(path).toPath()), StandardCharsets.UTF_8)).getJSONArray("features");
            for (int i = 0; i < features.length(); i++) all.add(features.getJSONObject(i));
        }
        for (JSONObject f : all) {
            JSONObject before = new JSONObject(f.getJSONObject("properties").toString());
            before.put(NightRules.AREA, f.optJSONObject("geometry"));
            JSONObject after = AlertReader.read(f);
            String id = before.getString("id");
            for (long now : new long[] {IsoTime.parse(before.getString("sent")) + 60_000, NOW}) {
                assertEquals(id, WarningRules.inEffect(before, now), WarningRules.inEffect(after, now));
                for (boolean es : new boolean[] {false, true}) assertEquals(id, WarningText.body(before, Collections.singletonList(before), now, PlaceClock.written(WarningRules.endText(before)), es, es), WarningText.body(after, Collections.singletonList(after), now, PlaceClock.written(WarningRules.endText(after)), es, es));
            }
            assertEquals(id, WarningText.event(before), WarningText.event(after));
            assertEquals(id, WarningRules.namesOf(before, new JSONObject(), "home"), WarningRules.namesOf(after, new JSONObject(), "home"));
            assertEquals(id, WarningRules.dangerLevel(before), WarningRules.dangerLevel(after), 0);
            assertEquals(id, WarningRules.leads(before), WarningRules.leads(after));
            assertEquals(id, WarningRules.watches(before), WarningRules.watches(after));
            assertEquals(id, WarningRules.danger(before), WarningRules.danger(after));
            assertEquals(id, NightRules.kind(before), NightRules.kind(after));
            assertEquals(id, NightRules.level(before, LAT, LON), NightRules.level(after, LAT, LON), 0);
            assertEquals(id, WarningRules.endText(before), WarningRules.endText(after));
        }
        System.out.println(all.size() + " whole messages read as they are");
    }
}
