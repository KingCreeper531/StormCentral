#include "pages.h"
#include "texts.h"
#include "utf8.h"
#include <charconv>
#include <format>

namespace storm::pages {
namespace {
std::string page(std::string_view body, bool spanish, std::string_view script = {}) {
    return std::format(
        R"(<!doctype html><html lang="{0}"><head><meta charset="utf-8"><title>Storm Central</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; {1} style-src 'unsafe-inline'">
<style>html,body{{height:100%;margin:0;background:#101c34;color:#b1bed5;font:14px/1.5 system-ui,"Segoe UI",sans-serif;user-select:none;cursor:default}}
main{{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;padding:0 24px;box-sizing:border-box}}
h1{{margin:0;font-size:15px;font-weight:600;color:#fff}}p{{margin:0;max-width:420px}}
a{{display:inline-block;margin-top:6px;padding:7px 14px;border:1px solid #2b3c5e;border-radius:6px;background:#1d2d4e;color:#fff;text-decoration:none}}
a:hover{{background:#2b3c5e}}a.primary{{margin-top:0;border-color:#fff;background:#fff;color:#101c34}}</style></head><body><main>{2}{3}</main>{4}</body></html>)",
        spanish ? "es" : "en", script.empty() ? "" : "script-src 'unsafe-inline'; connect-src https: http://127.0.0.1:*;", texts::icon, body, script);
}

struct Words {
    std::string_view title, now, nws, check, again;
};
constexpr Words EN{
    "Can't reach Storm Central",
    "There may be a warning you can't see here. Use weather.gov, a weather radio or local TV.",
    "Warnings on weather.gov",
    "Check your internet connection. The app opens by itself once it can.",
    "Try again",
};
constexpr Words ES{
    "No se puede conectar con Storm Central",
    "Puede haber un aviso que aquí no se ve. Consulta weather.gov, una radio meteorológica o la televisión local.",
    "Avisos en weather.gov",
    "Revisa tu conexión a internet. La app se abre sola en cuanto pueda.",
    "Reintentar",
};

struct BarWords {
    std::string_view back, close, browser, opening, failed, again;
};
constexpr BarWords BAR_EN{"Back", "Close", "Open in your browser", "Opening the page…", "This page couldn't be opened. Check your internet connection, or open it in your browser.", "Try again"};
constexpr BarWords BAR_ES{"Atrás", "Cerrar", "Abrir en tu navegador", "Abriendo la página…", "No se pudo abrir esta página. Revisa tu conexión a internet o ábrela en tu navegador.", "Reintentar"};

std::string button(std::string_view id, std::string_view label, std::string_view picture) {
    return std::format(
        R"(<a id="{0}" class="b" href="{1}{0}" title="{2}" aria-label="{2}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{3}</svg></a>)",
        id, ACTION, label, picture);
}
}

bool is_spanish(std::string_view language) {
    const auto l = utf8::lower(language);
    return l == "es" || l.starts_with("es-") || l.starts_with("es_");
}

std::string escape(std::string_view text) {
    std::string out;
    for (const char c : text) switch (c) {
        case '&': out += "&amp;"; break;
        case '<': out += "&lt;"; break;
        case '>': out += "&gt;"; break;
        case '"': out += "&quot;"; break;
        case '\'': out += "&#39;"; break;
        default: out += c;
    }
    return out;
}

std::string splash(bool spanish) { return page(spanish ? "<p>Iniciando Storm Central…</p>" : "<p>Starting Storm Central…</p>", spanish); }

std::string offline(std::string_view url, std::string_view reason, bool spanish) {
    const Words& w = spanish ? ES : EN;
    std::string to = say(Json(url));
    for (size_t at = 0; (at = to.find('<', at)) != to.npos;) to.replace(at, 1, "\\u003c");
    return page(
        std::format(R"(<h1>{}</h1><p>{}</p><a class="primary" href="https://www.weather.gov/alerts">{}</a><p>{}{}</p><a href="{}">{}</a>)", w.title, w.now, w.nws, w.check,
                    reason.empty() ? "" : std::format(" ({})", escape(reason)), escape(url), w.again),
        spanish, std::format(R"(<script>setInterval(()=>fetch({0},{{mode:"no-cors",cache:"no-store"}}).then(()=>location.replace({0}),()=>{{}}),15000)</script>)", to));
}

Color back_color(const std::optional<std::string>& bar) {
    uint32_t n = 0;
    if (!bar || bar->size() != 7 || std::from_chars(bar->data() + 1, bar->data() + 7, n, 16).ec != std::errc()) return FRAME;
    return {static_cast<uint8_t>(n >> 16), static_cast<uint8_t>(n >> 8), static_cast<uint8_t>(n)};
}
bool reads_dark_on(Color c) { return (c.r * 3 + c.g * 6 + c.b) / 10 > 140; }

std::string bar(const address::OutsideRequest& r) {
    const BarWords& w = r.spanish ? BAR_ES : BAR_EN;
    const Color c = back_color(r.bar);
    const bool dark = reads_dark_on(c);
    return std::format(
        R"(<!doctype html><html lang="{0}"><head><meta charset="utf-8"><title>Storm Central</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>*{{box-sizing:border-box}}html,body{{height:100%;margin:0;overflow:hidden;background:{1};color:{2};font:14px/1.4 system-ui,"Segoe UI",sans-serif;user-select:none;cursor:default}}
nav{{display:flex;align-items:center;gap:4px;height:{5}px;padding:0 6px}}
a{{color:inherit;text-decoration:none;outline-offset:-2px}}a:focus-visible{{outline:2px solid {2}}}
.b{{display:grid;place-items:center;width:44px;height:44px;border-radius:8px}}.b:hover,.t:hover{{background:{4}}}.b.off{{opacity:.35;pointer-events:none}}
p{{margin:0}}#address{{flex:1;min-width:0;padding:0 8px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:{3};user-select:text}}#host{{color:{2};font-weight:600}}
main{{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;height:calc(100% - {5}px);padding:0 24px;text-align:center}}main p{{max-width:420px}}
.t{{display:none;padding:11px 18px;border:1px solid {3};border-radius:8px}}.failed .t{{display:block}}</style></head>
<body><nav>{6}<p id="address"><span id="host"></span><span id="rest"></span></p>{7}{8}</nav>
<main role="status"><p id="status">{9}</p><a class="t" href="{10}again">{11}</a></main></body></html>)",
        r.spanish ? "es" : "en", std::format("#{:02x}{:02x}{:02x}", c.r, c.g, c.b), dark ? "#14171c" : "#ffffff", dark ? "#474c55" : "#b9c3d6", dark ? "rgba(0,0,0,.09)" : "rgba(255,255,255,.14)", BAR_HEIGHT,
        button("back", w.back, R"(<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>)"),
        button("browser", w.browser, R"(<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>)"),
        button("close", w.close, R"(<path d="M18 6 6 18"/><path d="m6 6 12 12"/>)"), w.opening, ACTION, w.again);
}

std::string bar_state(std::string_view at, bool can_go_back, bool failed, bool spanish) {
    const BarWords& w = spanish ? BAR_ES : BAR_EN;
    const auto parts = address::parts(at).value_or(address::Parts{});
    const Json state{{"host", parts.host}, {"rest", parts.rest}, {"back", can_go_back}, {"failed", failed}, {"status", failed ? w.failed : w.opening}};
    return std::format(
        R"((s=>{{const $=i=>document.getElementById(i);if(!$("host"))return;$("host").textContent=s.host;$("rest").textContent=s.rest;$("status").textContent=s.status;$("back").classList.toggle("off",!s.back);$("back").setAttribute("aria-disabled",String(!s.back));document.body.classList.toggle("failed",s.failed)}})({}))",
        say(state));
}
}
