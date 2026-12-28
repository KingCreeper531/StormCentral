package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;

import org.json.JSONObject;
import org.junit.Test;

public class WidgetDoubtTest {
    private static final long AT = IsoTime.parse("2026-06-24T15:00:00Z");

    private static long since(String warnings, int minutes) {
        return WidgetDoubt.since(new JSONObject("{\"warnings\":" + warnings + "}"), AT + minutes * 60_000L);
    }

    @Test
    public void saysHowOldTheWarningsAreWhenSilenceWouldReadAsNone() {
        String known = "{\"at\":\"2026-06-24T15:00:00.000Z\"}", unsure = "{\"at\":\"2026-06-24T15:00:00.000Z\",\"unsure\":true}";
        assertEquals(WidgetDoubt.NONE, since(known, 45));
        assertEquals(AT, since(known, 61));
        assertEquals(WidgetDoubt.NONE, since(unsure, 9));
        assertEquals(AT, since(unsure, 11));
        assertEquals(WidgetDoubt.NEVER, since("{\"at\":null,\"unsure\":true}", 0));
        // Nobody warns there, or the widget is from an app that didn't say.
        assertEquals(WidgetDoubt.NONE, since("null", 600));
        assertEquals(WidgetDoubt.NONE, WidgetDoubt.since(new JSONObject(), AT));
        assertEquals(WidgetDoubt.NONE, WidgetDoubt.since(null, AT));
    }
}
