#![windows_subsystem = "windows"]
//! The smallest window with the system's own web view and Storm Central in it: only for measuring (try.mjs).
//!   trial <address> <file for what the page says> <script for every page> <folder for its data> [seconds until it hides]
use std::{fs::OpenOptions, io::Write, time::{Duration, Instant}};
use tao::{dpi::LogicalSize, event::{Event, WindowEvent}, event_loop::{ControlFlow, EventLoop}, window::WindowBuilder};
use wry::{BackgroundThrottlingPolicy, PermissionResponse, WebContext, WebViewBuilder};

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let out = args[2].clone();
    let say = move |line: &str| {
        let mut f = OpenOptions::new().create(true).append(true).open(&out).unwrap();
        writeln!(f, "{line}").unwrap();
    };
    say(&format!("{{\"engine\":\"{}\"}}", wry::webview_version().unwrap_or_else(|e| format!("none: {e}"))));
    let script = std::fs::read_to_string(&args[3]).unwrap();
    let hide = args.get(5).and_then(|s| s.parse::<u64>().ok()).map(|s| Instant::now() + Duration::from_secs(s));
    let events = EventLoop::new();
    let window = WindowBuilder::new().with_title("Storm Central").with_inner_size(LogicalSize::new(1440.0, 900.0)).build(&events).unwrap();
    let mut context = WebContext::new(Some(args[4].clone().into()));
    let builder = WebViewBuilder::new_with_web_context(&mut context)
        .with_background_throttling(BackgroundThrottlingPolicy::Disabled)
        .with_permission_handler(|_| PermissionResponse::Allow)
        .with_initialization_script_for_main_only(script, true)
        .with_ipc_handler({ let say = say.clone(); move |m| say(m.body()) })
        .with_url(&args[1]);
    #[cfg(not(target_os = "linux"))]
    let view = builder.build(&window).unwrap();
    #[cfg(target_os = "linux")]
    let view = { use {tao::platform::unix::WindowExtUnix, wry::WebViewBuilderExtUnix}; builder.build_gtk(window.default_vbox().unwrap()).unwrap() };
    let mut shown = true;
    events.run(move |event, _, flow| {
        let _ = &view;
        *flow = ControlFlow::Wait;
        if let Some(at) = hide.filter(|_| shown) {
            if Instant::now() >= at { shown = false; window.set_visible(false); say("{\"hidden\":true}"); } else { *flow = ControlFlow::WaitUntil(at); }
        }
        if let Event::WindowEvent { event: WindowEvent::CloseRequested, .. } = event { *flow = ControlFlow::Exit; }
    });
}
