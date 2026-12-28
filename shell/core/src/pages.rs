//! The pages of the shell's own: while the app loads, when it can't be reached, and the bar above an outside page. They load
//! nothing, and everything in them that isn't ours goes in as text.
use crate::address::{self, OutsideRequest};

/// The app's dark frame (FRAME_COLOR in src/lib/theme.ts): windows while their page loads.
pub const FRAME: (u8, u8, u8, u8) = (0x10, 0x1c, 0x34, 255);
/// A pop-out has no frame, only the dark page (--color-page in globals.css).
pub const PAGE: (u8, u8, u8, u8) = (0x0e, 0x0f, 0x11, 255);

/// branding/icon-small.svg on its rounded tile, as desktop/start-pages.mjs has it.
const ICON: &str = include_str!("icon.svg");

/// Spanish when the system's first language is ("es-MX"), else English.
pub fn is_spanish(language: &str) -> bool {
    let l = language.to_ascii_lowercase();
    l == "es" || l.starts_with("es-") || l.starts_with("es_")
}

pub fn escape(text: &str) -> String {
    text.chars().fold(String::with_capacity(text.len()), |mut s, c| {
        match c {
            '&' => s.push_str("&amp;"),
            '<' => s.push_str("&lt;"),
            '>' => s.push_str("&gt;"),
            '"' => s.push_str("&quot;"),
            '\'' => s.push_str("&#39;"),
            c => s.push(c),
        }
        s
    })
}

fn page(body: &str, spanish: bool, script: &str) -> String {
    let lang = if spanish { "es" } else { "en" };
    let run = if script.is_empty() { "" } else { "script-src 'unsafe-inline'; connect-src https: http://127.0.0.1:*;" };
    format!(
        r##"<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><title>Storm Central</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; {run} style-src 'unsafe-inline'">
<style>html,body{{height:100%;margin:0;background:#101c34;color:#b1bed5;font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;user-select:none;cursor:default}}
main{{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;padding:0 24px;box-sizing:border-box}}
h1{{margin:0;font-size:15px;font-weight:600;color:#fff}}p{{margin:0;max-width:420px}}
a{{display:inline-block;margin-top:6px;padding:7px 14px;border:1px solid #2b3c5e;border-radius:6px;background:#1d2d4e;color:#fff;text-decoration:none}}
a:hover{{background:#2b3c5e}}a.primary{{margin-top:0;border-color:#fff;background:#fff;color:#101c34}}</style></head><body><main>{ICON}{body}</main>{script}</body></html>"##
    )
}

pub fn splash(spanish: bool) -> String {
    page(if spanish { "<p>Iniciando Storm Central…</p>" } else { "<p>Starting Storm Central…</p>" }, spanish, "")
}

struct Words {
    title: &'static str,
    now: &'static str,
    nws: &'static str,
    check: &'static str,
    again: &'static str,
}
const EN: Words = Words {
    title: "Can't reach Storm Central",
    now: "There may be a warning you can't see here. Use weather.gov, a weather radio or local TV.",
    nws: "Warnings on weather.gov",
    check: "Check your internet connection. The app opens by itself once it can.",
    again: "Try again",
};
const ES: Words = Words {
    title: "No se puede conectar con Storm Central",
    now: "Puede haber un aviso que aquí no se ve. Consulta weather.gov, una radio meteorológica o la televisión local.",
    nws: "Avisos en weather.gov",
    check: "Revisa tu conexión a internet. La app se abre sola en cuanto pueda.",
    again: "Reintentar",
};

/// In place of the app when it can't be loaded. The weather service's warnings come first; the link opens in the browser.
/// It looks every 15 seconds whether the app is there again: at login the network often comes after the app, and a page that
/// waits for somebody to press a button watches for no warnings.
pub fn offline(url: &str, reason: &str, spanish: bool) -> String {
    let w = if spanish { &ES } else { &EN };
    let reason = if reason.is_empty() { String::new() } else { format!(" ({})", escape(reason)) };
    let to = serde_json::to_string(url).unwrap_or_default().replace('<', "\\u003c");
    page(
        &format!(r#"<h1>{}</h1><p>{}</p><a class="primary" href="https://www.weather.gov/alerts">{}</a><p>{}{reason}</p><a href="{}">{}</a>"#, w.title, w.now, w.nws, w.check, escape(url), w.again),
        spanish,
        &format!(r#"<script>setInterval(()=>fetch({to},{{mode:"no-cors",cache:"no-store"}}).then(()=>location.replace({to}),()=>{{}}),15000)</script>"#),
    )
}

pub const BAR_HEIGHT: u32 = 52;
/// Where the bar's buttons lead: nowhere. They're links that the shell catches.
pub const ACTION: &str = "https://bar.invalid/";

struct BarWords {
    back: &'static str,
    close: &'static str,
    browser: &'static str,
    opening: &'static str,
    failed: &'static str,
    again: &'static str,
}
const BAR_EN: BarWords = BarWords { back: "Back", close: "Close", browser: "Open in your browser", opening: "Opening the page…", failed: "This page couldn't be opened. Check your internet connection, or open it in your browser.", again: "Try again" };
const BAR_ES: BarWords = BarWords { back: "Atrás", close: "Cerrar", browser: "Abrir en tu navegador", opening: "Abriendo la página…", failed: "No se pudo abrir esta página. Revisa tu conexión a internet o ábrela en tu navegador.", again: "Reintentar" };

/// The bar in the color the app's own frame has, whatever theme set it, with text that reads on it.
fn colors(bar: Option<&str>) -> (&str, &'static str, &'static str, &'static str) {
    let back = bar.unwrap_or("#101c34");
    let n = u32::from_str_radix(&back[1..], 16).unwrap_or(0);
    let light = ((n >> 16) * 3 + ((n >> 8) & 255) * 6 + (n & 255)) / 10 > 140;
    if light { (back, "#14171c", "#474c55", "rgba(0,0,0,.09)") } else { (back, "#ffffff", "#b9c3d6", "rgba(255,255,255,.14)") }
}

pub fn back_color(bar: Option<&str>) -> (u8, u8, u8, u8) {
    let n = u32::from_str_radix(&colors(bar).0[1..], 16).unwrap_or(0);
    ((n >> 16) as u8, (n >> 8) as u8, n as u8, 255)
}

fn icon(d: &str) -> String {
    format!(r#"<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{d}</svg>"#)
}

pub fn bar(r: &OutsideRequest) -> String {
    let w = if r.spanish { &BAR_ES } else { &BAR_EN };
    let (back, ink, muted, hover) = colors(r.bar.as_deref());
    let button = |id: &str, label: &str, d: &str| format!(r#"<a id="{id}" class="b" href="{ACTION}{id}" title="{label}" aria-label="{label}">{}</a>"#, icon(d));
    format!(
        r#"<!doctype html><html lang="{lang}"><head><meta charset="utf-8"><title>Storm Central</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>*{{box-sizing:border-box}}html,body{{height:100%;margin:0;overflow:hidden;background:{back};color:{ink};font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;user-select:none;cursor:default}}
nav{{display:flex;align-items:center;gap:4px;height:{BAR_HEIGHT}px;padding:0 6px}}
a{{color:inherit;text-decoration:none;outline-offset:-2px}}a:focus-visible{{outline:2px solid {ink}}}
.b{{display:grid;place-items:center;width:44px;height:44px;border-radius:8px}}.b:hover,.t:hover{{background:{hover}}}.b.off{{opacity:.35;pointer-events:none}}
p{{margin:0}}#address{{flex:1;min-width:0;padding:0 8px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:{muted};user-select:text}}#host{{color:{ink};font-weight:600}}
main{{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;height:calc(100% - {BAR_HEIGHT}px);padding:0 24px;text-align:center}}main p{{max-width:420px}}
.t{{display:none;padding:11px 18px;border:1px solid {muted};border-radius:8px}}.failed .t{{display:block}}</style></head>
<body><nav>{}<p id="address"><span id="host"></span><span id="rest"></span></p>{}{}</nav>
<main role="status"><p id="status">{}</p><a class="t" href="{ACTION}again">{}</a></main></body></html>"#,
        button("back", w.back, r#"<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>"#),
        button("browser", w.browser, r#"<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>"#),
        button("close", w.close, r#"<path d="M18 6 6 18"/><path d="m6 6 12 12"/>"#),
        w.opening,
        w.again,
        lang = if r.spanish { "es" } else { "en" },
    )
}

/// What the bar says now. Only data goes in, as text: an address can't become part of the bar.
pub fn bar_state(at: &str, can_go_back: bool, failed: bool, spanish: bool) -> String {
    let w = if spanish { &BAR_ES } else { &BAR_EN };
    let (host, rest) = address::parts(at).unwrap_or_default();
    let state = serde_json::json!({ "host": host, "rest": rest, "back": can_go_back, "failed": failed, "status": if failed { w.failed } else { w.opening } });
    format!(
        r#"(s=>{{const $=i=>document.getElementById(i);if(!$("host"))return;$("host").textContent=s.host;$("rest").textContent=s.rest;$("status").textContent=s.status;$("back").classList.toggle("off",!s.back);$("back").setAttribute("aria-disabled",String(!s.back));document.body.classList.toggle("failed",s.failed)}})({state})"#
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn leads_to_the_weather_services_warnings_before_anything_else() {
        let p = offline("https://app.example.com/", "ERR_NAME_NOT_RESOLVED", false);
        let links: Vec<_> = p.split("href=\"").skip(1).map(|s| s.split('"').next().unwrap()).collect();
        assert_eq!(links, ["https://www.weather.gov/alerts", "https://app.example.com/"]);
        assert!(p.contains("There may be a warning you can't see here.") && p.contains("(ERR_NAME_NOT_RESOLVED)"));
    }

    #[test]
    fn speaks_the_systems_language() {
        for l in ["es", "es-MX", "ES-es", "es_US.UTF-8"] {
            assert!(is_spanish(l), "{l}");
        }
        for l in ["", "en-US", "de-DE", "est-EE"] {
            assert!(!is_spanish(l), "{l}");
        }
        let p = offline("https://x/", "x", true);
        assert!(p.contains(r#"lang="es""#) && p.contains("Puede haber un aviso") && p.contains("Reintentar"));
    }

    #[test]
    fn cant_be_made_to_show_anything_by_what_the_failure_is_called() {
        let p = offline("https://x/</script><script>1", "<img src=x onerror=\"y\">", false);
        assert!(!p.contains("<img") && p.matches("<script>").count() == 1, "{p}");
        assert!(!bar_state("https://example.com/\"</script>", true, false, false).contains("\"\""));
    }

    #[test]
    fn the_bar_reads_on_any_color() {
        assert_eq!(colors(Some("#101c34")).1, "#ffffff");
        assert_eq!(colors(Some("#f4f1e8")).1, "#14171c");
        assert_eq!(back_color(None), FRAME);
        let es = OutsideRequest { url: "https://example.com/".into(), bar: None, spanish: true };
        assert!(bar(&es).contains("Abrir en tu navegador"));
    }
}
