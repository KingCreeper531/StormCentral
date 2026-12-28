package io.github.kingcreeper531.stormcentral;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * What to do about a weather service's alert, in a line of ours in Spanish: its headline is English. By the first that
 * fits the event's name. The list of src/lib/own-advice.ts, whose test holds this one to it.
 */
final class OwnAdvice {

    private static final String[][] LINES = {
            {"tornado (warning|emergency)|extreme wind warning", "Refúgiate ahora"},
            {"special marine warning", "Ve a un puerto seguro ahora"},
            {"thunderstorm warning", "Entra a un edificio ahora"},
            {"flash flood (warning|emergency)|dam break", "Ve a un terreno más alto ahora"},
            {"flood warning", "Aléjate del agua de la inundación"},
            {"(snow squall|dust storm) warning", "No salgas a conducir ahora"},
            {"tsunami warning", "Aléjate de la costa ahora"},
            {"tsunami advisory", "No entres al agua y aléjate de las playas, los ríos y los canales."},
            {"(storm surge|hurricane|typhoon) warning", "Haz lo que digan las autoridades"},
            {"evacuation|shelter in place|civil|nuclear|radiological|hazardous materials|law enforcement|^fire warning", "Haz ya lo que digan las autoridades"},
            {"small craft|gale|^storm w|hurricane force|hazardous seas|freezing spray|brisk wind|lake wind", "Quédate en el puerto o ve a uno, y ponte el chaleco salvavidas."},
            {" watch$", "Mantente al tanto y prepárate para actuar si se emite un aviso."},
            {"tropical storm warning|high wind", "El viento fuerte puede derribar árboles y cables eléctricos. Si las autoridades te dicen que evacúes, hazlo de inmediato."},
            {"(extreme cold|wind chill) warning", "La piel descubierta puede congelarse en minutos. Si tienes que salir, cúbrela toda y no te mojes."},
            {"cold|wind chill", "Este frío puede hacerte daño afuera. Cubre la piel descubierta."},
            {"wind advisory", "Pueden caer ramas y cables eléctricos. Asegura lo que esté suelto afuera."},
            {"heat", "Quédate en el lugar más fresco que puedas y bebe mucha agua."},
            {"ice storm|freezing rain", "Aplaza los viajes si puedes. Las carreteras y las aceras pueden cubrirse de hielo, y su peso puede tirar ramas y cables eléctricos."},
            {"(blizzard|winter storm|lake effect snow) warning", "Aplaza los viajes si puedes. La nieve y el viento pueden ocultar por completo la carretera en un momento, y puede haber carreteras cerradas."},
            {"winter|snow", "Puede ser difícil viajar. Sal con más tiempo."},
            {"fog", "De repente puede verse muy poco en la carretera. Reduce la velocidad."},
            {"smoke|air quality", "Deja el trabajo pesado al aire libre para cuando mejore el aire. Si tienes que salir, una mascarilla N95 protege del humo; una de tela no."},
            {"dust", "Si el polvo oculta la carretera, sal bien de ella y detente."},
            {"(coastal|lakeshore) flood|high surf", "La subida del agua y las olas pueden inundar las costas bajas. Mantente lejos del agua."},
            {"flood", "Puede acumularse agua en las carreteras y los lugares bajos. No entres en ella."},
            {"rip current|beach hazards", "No entres al agua, o nada solo donde haya salvavidas."},
            {"red flag|extreme fire", "No enciendas fuego al aire libre: podría extenderse rápido."},
            {"avalanche", "No pases por laderas nevadas empinadas ni por debajo de ellas."},
    };

    private OwnAdvice() {}

    /** "Refúgiate ahora."; "" where nothing fits. {@code worst}: destructive wind, or a "particularly dangerous situation"; {@code flood}: a flash flood emergency. As actionFor on the page, whatever its name. */
    static String line(String event, boolean worst, boolean flood) {
        String name = event.toLowerCase(Locale.US);
        if (flood && !name.contains("tornado") && !name.endsWith(" watch")) return "Ve a un terreno más alto ahora.";
        if (worst && name.contains("thunderstorm warning")) return "Refúgiate ahora.";
        for (String[] l : LINES) {
            if (Pattern.compile(l[0], Pattern.CASE_INSENSITIVE).matcher(event).find()) return l[1].endsWith(".") ? l[1] : l[1] + ".";
        }
        return "";
    }
}
