#include "words.h"
#include "pages.h"
#include "win.h"

namespace storm {
namespace {
constexpr Words EN{
    .open = "Open Storm Central",
    .check = "Check for updates…",
    .help = "Help",
    .notes = "Release notes",
    .logs = "Open logs folder",
    .licenses = "Licenses",
    .about = "About Storm Central",
    .quit = "Quit",
    .hint = "Storm Central is still running",
    .hint_tray = "It keeps checking for warnings. Quit from the tray icon.",
    .air = "You're on air",
    .air_all = "Broadcast mode's picture closes with Storm Central. Your streaming program has nothing to show then.",
    .air_picture = "Your streaming program has nothing to show without this picture.",
    .stay = "Stay on air",
    .end_air = "End the broadcast",
    .close_picture = "Close the picture",
    .up_to_date = "Storm Central is up to date",
    .no_check = "Couldn't check for updates",
    .no_check_why = "Check your internet connection and try again.",
    .store = "Storm Central updates through the Microsoft Store. New versions install automatically.",
    .downloading = "The new version is downloading. You'll be asked to restart when it's ready.",
    .ready = "Storm Central {v} is ready to install",
    .ready_why = "Restart to finish updating. If you choose Later, the update installs the next time you quit.",
    .restart = "Restart now",
    .later = "Later",
    .lost = "Please choose your place again",
    .lost_why = "This is a new version of the app. Your saved places and alert settings from the old one couldn't be brought along. Until you choose your place, Storm Central can't warn you about it.",
    .signed_out = "Please sign in again",
    .signed_out_why = "This is a new version of the app. Your places and settings came along, your sign-in didn't.",
    .saved = "Saved in your downloads",
    .no_view = "A part of Windows is missing",
    .no_view_why = "Storm Central shows its pages with Microsoft Edge WebView2, which this PC doesn't have. It's free from Microsoft. Install it, then open Storm Central again. Until then the app can't warn you: use weather.gov, a weather radio or local TV.",
    .get_view = "Get it from Microsoft",
    .ok = "OK",
    .cancel = "Cancel",
    .about_why = "Open-data weather, NEXRAD radar and a community spotter network.",
};

constexpr Words ES{
    .open = "Abrir Storm Central",
    .check = "Buscar actualizaciones…",
    .help = "Ayuda",
    .notes = "Novedades",
    .logs = "Abrir la carpeta de registros",
    .licenses = "Licencias",
    .about = "Acerca de Storm Central",
    .quit = "Salir",
    .hint = "Storm Central sigue funcionando",
    .hint_tray = "Sigue buscando avisos. Para salir, usa el icono junto al reloj.",
    .air = "Estás en directo",
    .air_all = "La imagen del modo Transmisión se cierra con Storm Central. Tu programa de streaming no tendrá nada que mostrar.",
    .air_picture = "Sin esta imagen, tu programa de streaming no tiene nada que mostrar.",
    .stay = "Seguir en directo",
    .end_air = "Terminar la transmisión",
    .close_picture = "Cerrar la imagen",
    .up_to_date = "Storm Central está actualizado",
    .no_check = "No se pudo buscar actualizaciones",
    .no_check_why = "Revisa tu conexión a internet e inténtalo de nuevo.",
    .store = "Storm Central se actualiza a través de Microsoft Store. Las versiones nuevas se instalan solas.",
    .downloading = "La versión nueva se está descargando. Se te pedirá reiniciar cuando esté lista.",
    .ready = "Storm Central {v} está listo para instalarse",
    .ready_why = "Reinicia para terminar la actualización. Si eliges Más tarde, se instalará la próxima vez que salgas.",
    .restart = "Reiniciar ahora",
    .later = "Más tarde",
    .lost = "Vuelve a elegir tu lugar",
    .lost_why = "Esta es una versión nueva de la app. No se pudieron traer tus lugares guardados ni los ajustes de avisos de la anterior. Hasta que elijas tu lugar, Storm Central no puede avisarte.",
    .signed_out = "Vuelve a iniciar sesión",
    .signed_out_why = "Esta es una versión nueva de la app. Tus lugares y ajustes siguen aquí, pero tu sesión no.",
    .saved = "Guardado en tus descargas",
    .no_view = "Falta una parte de Windows",
    .no_view_why = "Storm Central muestra sus páginas con Microsoft Edge WebView2, que este PC no tiene. Microsoft lo ofrece gratis. Instálalo y vuelve a abrir Storm Central. Hasta entonces la app no puede avisarte: consulta weather.gov, una radio meteorológica o la televisión local.",
    .get_view = "Obtenerlo de Microsoft",
    .ok = "Aceptar",
    .cancel = "Cancelar",
    .about_why = "Tiempo con datos abiertos, radar NEXRAD y una red de observadores.",
};
}

bool is_spanish() {
    static const bool is = pages::is_spanish(win::language());
    return is;
}
const Words& words() { return is_spanish() ? ES : EN; }
}
