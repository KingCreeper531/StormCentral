package io.github.kingcreeper531.stormcentral;

import org.json.JSONObject;

/** The units chosen in the app, from its saved settings. Nothing of Android in here, so what uses it is tested without a phone. */
final class Units {

    private Units() {}

    static String of(JSONObject cfg, String what, String missing) {
        JSONObject units = cfg.optJSONObject("units");
        return units == null ? missing : units.optString(what, missing);
    }

    static boolean fahrenheit(JSONObject cfg) {
        return !"C".equals(of(cfg, "temp", "F"));
    }

    /** Miles, not kilometres. Settings saved by an older version go by the temperature. */
    static boolean miles(JSONObject cfg) {
        return "mi".equals(of(cfg, "distance", fahrenheit(cfg) ? "mi" : "km"));
    }

    /** Hail in inches, not millimetres (the rain unit). */
    static boolean inches(JSONObject cfg) {
        return "in".equals(of(cfg, "precip", fahrenheit(cfg) ? "in" : "mm"));
    }

    /** "36 mph". {@code unit}: as in the settings, {@code of(cfg, "wind", "mph")}. */
    static String wind(double kmh, String unit) {
        switch (unit) {
            case "kmh": return Math.round(kmh) + " km/h";
            case "ms": return Math.round(kmh / 3.6) + " m/s";
            case "kn": return Math.round(kmh / 1.852) + " kn";
            default: return Math.round(kmh / 1.609) + " mph";
        }
    }
}
