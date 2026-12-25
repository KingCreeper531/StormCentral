package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Test;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.TimeZone;

/** Environment Canada's warnings on Android, on the same list the page's tests run (src/lib/feeds/canada-alerts.test.ts). */
public class CanadaTextTest {

    private static final long MINUTE = 60_000L;

    private final TimeZone machine = TimeZone.getDefault();

    @After
    public void machineAgain() {
        TimeZone.setDefault(machine);
    }

    private static JSONArray cases() throws IOException, JSONException {
        return checks().getJSONArray("cases");
    }

    private static JSONObject checks() throws IOException, JSONException {
        File dir = new File("").getAbsoluteFile();
        while (dir != null && !new File(dir, "src/lib/alerting/canada-checks.json").exists()) dir = dir.getParentFile();
        return new JSONObject(new String(Files.readAllBytes(new File(dir, "src/lib/alerting/canada-checks.json").toPath()), StandardCharsets.UTF_8));
    }

    private static List<JSONObject> listed(JSONObject... alerts) throws JSONException {
        JSONArray all = new JSONArray();
        for (JSONObject a : alerts) all.put(a);
        JSONArray features = CanadaText.asNws(new JSONObject().put("alerts", all)).getJSONArray("features");
        List<JSONObject> out = new ArrayList<>();
        for (int i = 0; i < features.length(); i++) out.add(features.getJSONObject(i).getJSONObject("properties"));
        return out;
    }

    @Test
    public void saysWhatThePageSays() throws Exception {
        JSONArray cases = cases();
        assertTrue(cases.length() > 10);
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            JSONObject alert = c.getJSONObject("alert");
            long at = IsoTime.parse(c.getString("at"));
            // On a phone there.
            TimeZone.setDefault(IsoTime.zone(alert.getString("sent")));
            assertEquals(c.getString("title"), CanadaText.title(alert, c.getString("place")));
            assertEquals(c.getString("en"), WarningText.body(alert, new ArrayList<JSONObject>(), at, PlaceClock.written(WarningRules.endText(alert)), false, true));
            assertEquals(c.getString("es"), WarningText.body(alert, new ArrayList<JSONObject>(), at, PlaceClock.written(WarningRules.endText(alert)), true, true));
            assertEquals(c.getDouble("level"), WarningRules.dangerLevel(alert), 0);
            JSONObject only = new JSONObject();
            for (String kind : new String[] {"tornado", "tropical", "severe", "flood", "fire", "winter", "heat", "wind", "other"}) only.put(kind, kind.equals(c.getString("category")));
            assertTrue(alert.getString("event"), WarningRules.wanted(alert, new JSONObject().put("categories", only)));
            only.put(c.getString("category"), false);
            assertFalse(alert.getString("event"), WarningRules.wanted(alert, new JSONObject().put("categories", only)));
        }
    }

    /** On a phone from elsewhere it says whose time it is. */
    @Test
    public void namesTheClockOfAnotherPlace() throws Exception {
        TimeZone.setDefault(TimeZone.getTimeZone("America/Vancouver"));
        JSONObject c = cases().getJSONObject(0);
        JSONObject alert = c.getJSONObject("alert");
        long at = IsoTime.parse(c.getString("at"));
        assertTrue(WarningText.body(alert, new ArrayList<JSONObject>(), at, PlaceClock.own(), false, true).startsWith("Orange. Until Sat 01:00 local time. "));
        assertTrue(WarningText.body(alert, new ArrayList<JSONObject>(), at, PlaceClock.own(), true, true).startsWith("Orange. Hasta el sáb a la 01:00 hora local. "));
        assertEquals("samedi à 1\u00a0h (heure locale)", CanadaText.frenchTime(alert.getString("ends"), at));
    }

    /** An alert keeps its number in a region however often it's published anew. */
    @Test
    public void tellsOnceAndAgainWhenItGetsWorse() throws Exception {
        JSONObject alert = cases().getJSONObject(0).getJSONObject("alert");
        long now = IsoTime.parse(cases().getJSONObject(0).getString("at"));
        JSONObject told = new JSONObject();
        JSONObject levels = new JSONObject();
        int[] news = new int[4];
        String[] severity = {"Moderate", "Moderate", "Severe", "Moderate"};
        for (int i = 0; i < severity.length; i++) {
            JSONObject again = new JSONObject(alert.toString()).put("severity", severity[i]).put("sent", "2026-12-24T19:0" + i + ":00-05:00");
            for (WarningRules.News n : WarningRules.newsFor(told, levels, listed(again), "home", now + i * MINUTE)) {
                WarningRules.remember(told, levels, n);
                news[i]++;
            }
        }
        assertEquals("[1, 0, 1, 0]", java.util.Arrays.toString(news));
        // Off the list before its end: missing, and gone once a second list lacks it too.
        List<WarningRules.News> since = WarningRules.sinceTold(told, levels, listed(), "home", now, new JSONObject(), now);
        assertFalse(since.isEmpty());
        for (WarningRules.News n : since) assertTrue(n.gone && n.event.startsWith("eccc:"));
    }

    @Test
    public void takesNothingDownByAListThatMayLackSome() throws Exception {
        JSONObject answer = new JSONObject().put("alerts", new JSONArray()).put("updated", "2026-12-25T00:05:57Z").put("listChanged", "2026-12-25T00:05:57Z");
        assertEquals("2026-12-25T00:05:57Z", CanadaText.asNws(answer).getString("updated"));
        assertEquals(IsoTime.NONE, IsoTime.parse(WarningRules.str(CanadaText.asNws(answer.put("partial", true)), "updated")));
        assertTrue(CanadaText.saysNothing(CanadaText.asNws(answer)));
        assertFalse(CanadaText.saysNothing(CanadaText.asNws(new JSONObject().put("alerts", new JSONArray()).put("listChanged", "2026-12-25T00:05:57Z"))));
        // No list at all is no "nothing out there".
        assertFalse(CanadaText.asNws(new JSONObject().put("error", "x")).has("features"));
    }

    /** The reader of the NWS's messages must leave them as they are, and the alarm for the night isn't for them yet, nor the page's lead for names nobody here knows. */
    @Test
    public void staysWholeAndRingsNoAlarm() throws Exception {
        JSONObject alert = new JSONObject(cases().getJSONObject(0).getJSONObject("alert").toString()).put("event", "Tornado Warning");
        JSONObject read = AlertReader.read(CanadaText.asNws(new JSONObject().put("alerts", new JSONArray().put(alert))).getJSONArray("features").get(0));
        assertEquals(alert.toString(), read.toString());
        assertEquals("", NightRules.kind(read));
        NightRules.placeAt(read, 46.1, -64.8);
        assertFalse(read.has(NightRules.AREA));
        assertTrue(WarningRules.leads(read));
        for (String event : new String[] {"Arctic Outflow Warning", "Rainfall Warning"}) assertFalse(WarningRules.leads(alert.put("event", event)));
        // One that can't be told counts as unread.
        JSONArray broken = CanadaText.asNws(new JSONObject().put("alerts", new JSONArray().put("x").put(new JSONObject(alert.toString()).put("event", "")).put(new JSONObject().put("event", "Rainfall Warning")))).getJSONArray("features");
        assertEquals(3, broken.length());
        for (int i = 0; i < 3; i++) assertEquals(null, AlertReader.read(broken.get(i)));
    }

    /** By its color, as the page does: the briefing promises no dry weather under one, and red has the faster lights. */
    @Test
    public void knowsByTheColorWhatLeads() throws Exception {
        JSONArray leads = checks().getJSONArray("leads");
        for (int i = 0; i < leads.length(); i++) {
            JSONObject c = leads.getJSONObject(i);
            JSONObject read = AlertReader.read(CanadaText.asNws(new JSONObject().put("alerts", new JSONArray().put(c.getJSONObject("alert").put("said", new JSONObject().put("lang", "en"))))).getJSONArray("features").get(0));
            assertEquals(read.toString(), c.getBoolean("leads"), WarningRules.leads(read));
        }
        for (String color : new String[] {"Red", "Rouge"}) assertTrue(CanadaText.isRed(CanadaText.body(new JSONObject().put("said", new JSONObject().put("lang", "Red".equals(color) ? "en" : "fr").put("color", color).put("text", "Stay in.")), 0, false, true)));
        assertFalse(CanadaText.isRed("Orange. Until 6 PM."));
        assertFalse(CanadaText.isRed("Red Deer: rain."));
        assertFalse(CanadaText.isRed(null));
    }

    @Test
    public void saysWhereTheRestIsOfATextThatIsTooLong() throws Exception {
        JSONObject c = cases().getJSONObject(0);
        long at = IsoTime.parse(c.getString("at"));
        StringBuilder text = new StringBuilder("Snow squalls are expected.\n\n");
        while (text.length() < 1500) text.append("Road closures are possible. ");
        text.append("Stay home.");
        for (String lang : new String[] {"en", "fr"}) {
            JSONObject said = new JSONObject().put("lang", lang).put("name", "Snow squall warning").put("text", text.toString());
            JSONObject alert = new JSONObject(c.getJSONObject("alert").toString()).put("said", said);
            for (boolean es : new boolean[] {false, true}) {
                String body = CanadaText.body(alert, at, es, true);
                String more = lang.equals("fr") ? "Touchez pour lire l\u2019alerte complète sur meteo.gc.ca." : es ? "Toca para leer el aviso completo." : "Tap for the whole warning.";
                assertTrue(body, body.length() <= CanadaText.ROOM && body.length() > 980);
                assertTrue(body, body.endsWith("…\n\n" + more));
                // Up to there it's Canada's own, whole words.
                String kept = body.substring(body.indexOf("Snow squalls"), body.length() - more.length() - 3);
                assertTrue(kept, text.toString().startsWith(kept) && Character.isWhitespace(text.charAt(kept.length())));
            }
        }
        // One that fits isn't touched.
        StringBuilder full = new StringBuilder();
        for (int i = 0; i < CanadaText.ROOM; i++) full.append('a');
        assertEquals(full.toString(), CanadaText.fitted(full.toString(), "x"));
    }

    @Test
    public void opensThePlaceOrCanadasFrenchPage() throws Exception {
        JSONArray cases = cases();
        JSONObject english = cases.getJSONObject(0).getJSONObject("alert");
        JSONObject french = cases.getJSONObject(1).getJSONObject("alert");
        assertEquals("https://app.stormcentralwx.com/?mode=daily&lat=46.1000&lon=-64.8000&name=Baie-Saint-Paul+%26+Caf%C3%A9", CanadaText.page(english, "https://app.stormcentralwx.com", 46.1, -64.8, "Baie-Saint-Paul & Café"));
        assertEquals("https://meteo.gc.ca/fr/location/index.html?coords=46.10,-64.80", CanadaText.page(french, null, 46.1, -64.8, "Moncton"));
        assertEquals(null, CanadaText.page(english, null, 46.1, -64.8, "Moncton"));
    }
}
