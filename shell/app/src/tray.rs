//! The icon beside the clock, or in the Mac's menu bar: the temperature that the page draws, and the way back to a window
//! that's out of sight.
use crate::{system, words::words};
use storm_core::tray::{self as status, Status};
use tray_icon::{Icon, MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent, menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu}};

pub struct Tray {
    icon: TrayIcon,
    shown: Status,
}

/// A PNG's pixels.
pub fn pixels(png: &[u8]) -> Option<(Vec<u8>, u32, u32)> {
    let mut d = png::Decoder::new(std::io::Cursor::new(png));
    d.set_transformations(png::Transformations::normalize_to_color8() | png::Transformations::ALPHA);
    let mut r = d.read_info().ok()?;
    let mut b = vec![0; r.output_buffer_size()?];
    let i = r.next_frame(&mut b).ok()?;
    b.truncate(i.buffer_size());
    let rgba = match i.color_type {
        png::ColorType::Rgba => b,
        png::ColorType::GrayscaleAlpha => b.chunks_exact(2).flat_map(|p| [p[0], p[0], p[0], p[1]]).collect(),
        _ => return None,
    };
    Some((rgba, i.width, i.height))
}

/// Smaller, each pixel the average of what it covers: Windows would leave some out, and thin digits with them.
fn shrink(from: (Vec<u8>, u32, u32), to: u32) -> (Vec<u8>, u32, u32) {
    let (px, w, h) = from;
    if to == 0 || to >= w || w != h {
        return (px, w, h);
    }
    let k = f64::from(w) / f64::from(to);
    let mut out = Vec::with_capacity((to * to * 4) as usize);
    for y in 0..to {
        for x in 0..to {
            let (mut c, mut a, mut all) = ([0f64; 3], 0f64, 0f64);
            let span = |n: u32| (f64::from(n) * k, f64::from(n + 1) * k);
            let ((x0, x1), (y0, y1)) = (span(x), span(y));
            for sy in y0 as u32..(y1.ceil() as u32).min(h) {
                for sx in x0 as u32..(x1.ceil() as u32).min(w) {
                    let part = (x1.min(f64::from(sx + 1)) - x0.max(f64::from(sx))) * (y1.min(f64::from(sy + 1)) - y0.max(f64::from(sy)));
                    let i = ((sy * w + sx) * 4) as usize;
                    let alpha = f64::from(px[i + 3]) * part;
                    (0..3).for_each(|n| c[n] += f64::from(px[i + n]) * alpha);
                    a += alpha;
                    all += part;
                }
            }
            out.extend(c.map(|v| if a > 0.0 { (v / a).round() as u8 } else { 0 }));
            out.push((a / all).round() as u8);
        }
    }
    (out, to, to)
}

fn icon(png: &[u8]) -> Option<Icon> {
    let (px, w, h) = shrink(pixels(png)?, system::tray_size());
    Icon::from_rgba(px, w, h).ok()
}

impl Tray {
    /// `on` gets what's picked: "open" also for a click on the icon.
    pub fn new(on: impl Fn(String) + Send + Sync + Clone + 'static) -> Result<Tray, Box<dyn std::error::Error>> {
        let w = words();
        let item = |id: &str, text: &str| MenuItem::with_id(id, text, true, None);
        let help = Submenu::with_items(w.help, true, &[&item("notes", w.notes), &item("logs", w.logs), &item("licenses", w.licenses), &item("about", w.about)])?;
        let menu = Menu::with_items(&[&item("open", w.open), &item("check", w.check), &help, &PredefinedMenuItem::separator(), &item("quit", w.quit)])?;
        let mut b = TrayIconBuilder::new().with_menu(Box::new(menu)).with_tooltip("Storm Central").with_menu_on_left_click(cfg!(target_os = "macos"));
        b = match pixels(system::TRAY_ICON).and_then(|(p, w, h)| Icon::from_rgba(p, w, h).ok()) {
            #[cfg(target_os = "macos")]
            Some(i) => b.with_icon_templated(i),
            #[cfg(not(target_os = "macos"))]
            Some(i) => b.with_icon(i),
            None => b,
        };
        let icon = b.build()?;
        let (menu, click) = (on.clone(), on);
        MenuEvent::set_event_handler(Some(std::sync::Arc::new(move |e: MenuEvent| menu(e.id.0))));
        TrayIconEvent::set_event_handler(Some(move |e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                if !cfg!(target_os = "macos") {
                    click("open".into());
                }
            }
        }));
        Ok(Tray { icon, shown: Status::default() })
    }

    pub fn set(&mut self, s: &Status) {
        if *s == self.shown {
            return;
        }
        let _ = self.icon.set_tooltip(Some(status::tooltip(s, system::TOOLTIP)));
        if cfg!(target_os = "macos") {
            self.icon.set_title(Some(status::title(s)));
        } else if s.icon != self.shown.icon {
            let i = s.icon.as_deref().and_then(icon).or_else(|| icon(system::TRAY_ICON));
            let _ = self.icon.set_icon(i);
        }
        self.shown = s.clone();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shrinks_without_losing_a_line() {
        // A white line one pixel wide on nothing, 4 to 2: half as strong, still white.
        let mut px = vec![0u8; 4 * 4 * 4];
        (0..4).for_each(|y| px[(y * 4 + 1) * 4..(y * 4 + 2) * 4].copy_from_slice(&[255, 255, 255, 255]));
        let (out, w, _) = shrink((px.clone(), 4, 4), 2);
        assert_eq!((w, &out[..4], &out[4..8]), (2, &[255, 255, 255, 128][..], &[0, 0, 0, 0][..]));
        assert_eq!(shrink((px.clone(), 4, 4), 32).0, px);
    }

    #[test]
    fn reads_its_own_icons() {
        assert!(icon(system::TRAY_ICON).is_some());
        assert!(icon(b"no picture").is_none());
    }
}
