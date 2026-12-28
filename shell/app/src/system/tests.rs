//! Only with `--features tests`: lets a test look into the app's page and press its window's buttons, over a socket of this
//! computer (STORM_TEST_PORT). A line of JSON in, one out. Chromium has a debugging port of its own for that; the others don't.
use crate::{App, Go, Proxy};
use serde_json::{Value, json};
use std::{io::{BufRead, BufReader, Write}, net::{TcpListener, TcpStream}, sync::mpsc::{Sender, channel}, time::Duration};
use tao::event::WindowEvent;

#[derive(Clone, Debug)]
pub struct Try {
    what: Value,
    say: Sender<Value>,
}

pub fn listen(to: Proxy) {
    let Some(port) = std::env::var("STORM_TEST_PORT").ok().and_then(|p| p.parse::<u16>().ok()) else { return };
    let l = TcpListener::bind(("127.0.0.1", port)).expect("the test's port");
    std::thread::spawn(move || {
        for s in l.incoming().flatten() {
            let to = to.clone();
            std::thread::spawn(move || serve(s, to));
        }
    });
}

fn serve(s: TcpStream, to: Proxy) {
    let mut out = s.try_clone().unwrap();
    for line in BufReader::new(s).lines().map_while(Result::ok) {
        let (say, hear) = channel();
        to.send(Go::Test(Try { what: serde_json::from_str(&line).unwrap_or_default(), say }));
        let answer = hear.recv_timeout(Duration::from_secs(20)).unwrap_or(json!("no answer"));
        if writeln!(out, "{answer}").is_err() {
            return;
        }
    }
}

impl App {
    pub fn test(&mut self, t: Try) {
        let w = &t.what;
        let view = |f: &dyn Fn(&wry::WebView)| match w["in"].as_u64() {
            None => { if let Some(m) = &self.main { f(&m.view) } }
            Some(n) => { if let Some(p) = self.panes.open.borrow().get(n as usize) { f(&p.view) } }
        };
        match w["do"].as_str().unwrap_or("") {
            // The answer has to be a text: say JSON.stringify(...).
            "eval" => view(&|v| {
                let say = t.say.clone();
                let _ = v.evaluate_script_with_callback(w["code"].as_str().unwrap_or(""), move |r| { let _ = say.send(serde_json::from_str(&r).unwrap_or(json!(r))); });
            }),
            "windows" => {
                let main = self.main.as_ref().map(|m| json!({ "visible": m.window.is_visible(), "at": crate::panes::rect_of(&m.window).map(|r| [r.x, r.y, r.width, r.height]), "maximized": m.window.is_maximized() }));
                let panes: Vec<Value> = self.panes.open.borrow().iter().map(|p| json!({ "picture": p.picture, "title": p.window.title(), "visible": p.window.is_visible(), "at": crate::panes::rect_of(&p.window).map(|r| [r.x, r.y, r.width, r.height]), "maximized": p.window.is_maximized() })).collect();
                let _ = t.say.send(json!({ "main": main, "panes": panes, "outside": self.outside.as_ref().map(|o| o.window.title()), "trayShown": self.tray_shown }));
            }
            "close" => {
                let id = match w["in"].as_u64() {
                    None => self.main.as_ref().map(|m| m.window.id()),
                    Some(n) => self.panes.open.borrow().get(n as usize).map(|p| p.window.id()),
                };
                if let Some(id) = id {
                    self.window(id, WindowEvent::CloseRequested);
                }
                let _ = t.say.send(json!(true));
            }
            "menu" => {
                self.menu(w["id"].as_str().unwrap_or(""));
                let _ = t.say.send(json!(true));
            }
            "cookies" => view(&|v| {
                let all = v.cookies_for_url(w["url"].as_str().unwrap_or("")).unwrap_or_default();
                let _ = t.say.send(all.iter().map(|c| json!({ "name": c.name(), "value": c.value(), "path": c.path(), "domain": c.domain(), "secure": c.secure(), "httpOnly": c.http_only() })).collect());
            }),
            // Presses the newest notification.
            "note" => {
                if let Some(id) = self.rest.showing.iter().max_by_key(|(_, (_, at))| *at).map(|(id, _)| *id) { self.to.send(Go::Note(id, "click")); }
                let _ = t.say.send(json!(true));
            }
            "break" => {
                self.rest_broken("a test");
                let _ = t.say.send(json!(true));
            }
            "look" => {
                self.look();
                let _ = t.say.send(json!(true));
            }
            _ => { let _ = t.say.send(json!("unknown")); }
        }
    }
}
