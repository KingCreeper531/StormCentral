//! Where windows open: where they were, if a monitor is still there; else pop-outs on another monitor than the workspace's
//! (that's what they're popped out for), and Broadcast mode's picture in the picture's shape.
use serde_json::{Value, json};

/// In the system's own units: pixels on Windows, points on a Mac.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

/// The part of a monitor windows may cover, and how many pixels one of its points has.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Monitor {
    pub area: Rect,
    pub scale: f64,
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Saved {
    pub rect: Rect,
    pub maximized: bool,
}

fn rect(v: &Value) -> Option<Rect> {
    let n = |k: &str| v.get(k)?.as_f64().filter(|n| n.abs() < 100_000.0).map(|n| n.round() as i32);
    Some(Rect { x: n("x")?, y: n("y")?, width: n("width")?, height: n("height")? })
}

/// Enough of the window, and its title bar, is on a monitor to take hold of it.
fn within_reach(r: Rect, monitors: &[Monitor]) -> bool {
    monitors.iter().any(|m| {
        let a = m.area;
        r.x < a.x + a.width - 64 && r.x + r.width > a.x + 64 && r.y >= a.y - 8 && r.y < a.y + a.height - 64
    })
}

/// Reads a saved place. The old app wrote `bounds` in points; `at` is ours, in the system's units.
pub fn read(text: &str, monitors: &[Monitor], in_points: bool) -> Option<Saved> {
    let v: Value = serde_json::from_str(text).ok()?;
    let maximized = v.get("maximized").and_then(Value::as_bool).unwrap_or(false);
    let place = |r: Rect, scale: f64| {
        let least = |n: i32| f64::from(n) * scale;
        (f64::from(r.width) >= least(320) && f64::from(r.height) >= least(240) && within_reach(r, monitors)).then_some(Saved { rect: r, maximized })
    };
    if let Some(r) = v.get("at").and_then(rect) {
        return place(r, 1.0);
    }
    let r = rect(v.get("bounds")?)?;
    // One scale for all monitors is the usual case; with several the size is right for the first, and the check above decides.
    let k = if in_points { 1.0 } else { monitors.first().map_or(1.0, |m| m.scale) };
    let by = |n: i32| (f64::from(n) * k).round() as i32;
    place(Rect { x: by(r.x), y: by(r.y), width: by(r.width), height: by(r.height) }, k)
}

/// With `bounds` too, for the old app, should it come back.
pub fn write(s: Saved, scale: f64, in_points: bool) -> String {
    let k = if in_points { 1.0 } else { scale };
    let by = |n: i32| (f64::from(n) / k).round();
    let r = s.rect;
    json!({ "bounds": { "x": by(r.x), "y": by(r.y), "width": by(r.width), "height": by(r.height) }, "maximized": s.maximized, "at": { "x": r.x, "y": r.y, "width": r.width, "height": r.height } }).to_string()
}

fn middle(area: Rect, width: i32, height: i32) -> Rect {
    Rect { x: area.x + (area.width - width) / 2, y: area.y + (area.height - height) / 2, width, height }
}

fn points(m: &Monitor, n: i32, in_points: bool) -> i32 {
    if in_points { n } else { (f64::from(n) * m.scale).round() as i32 }
}

/// The main window the first time.
pub fn first(monitor: &Monitor, in_points: bool) -> Rect {
    middle(monitor.area, points(monitor, 1440, in_points).min(monitor.area.width), points(monitor, 900, in_points).min(monitor.area.height))
}

/// A window for reading: a pop-out where there's one monitor only, or an outside page.
pub fn reading(monitor: &Monitor, height: i32, in_points: bool) -> Rect {
    middle(monitor.area, points(monitor, 1100, in_points).min(monitor.area.width), points(monitor, height, in_points).min(monitor.area.height))
}

/// A pop-out's first place: filling a monitor other than the workspace's, or beside it when there's only one.
pub fn popout(home: usize, monitors: &[Monitor], in_points: bool) -> Option<Saved> {
    let other = monitors.iter().enumerate().find(|(i, _)| *i != home).map(|(_, m)| m);
    let on = other.or(monitors.first())?;
    Some(Saved { rect: reading(on, 820, in_points), maximized: other.is_some() })
}

/// The picture's first place, and how large its page is: the size of the video, or as large as the monitor has room for.
pub fn picture(tall: bool, home: usize, monitors: &[Monitor]) -> Option<Rect> {
    let on = monitors.iter().enumerate().find(|(i, _)| *i != home).map(|(_, m)| m).or(monitors.first())?;
    let (w, h) = if tall { (1080.0, 1920.0) } else { (1920.0, 1080.0) };
    let a = on.area;
    let k = 1f64.min(f64::from(a.width) * 0.9 / w).min(f64::from(a.height) * 0.86 / h);
    Some(middle(a, (w * k).round() as i32, (h * k).round() as i32))
}

/// The picture's last place, unless it had the other shape by then: wide or vertical can be switched while it's open.
pub fn picture_again(saved: Saved, tall: bool) -> Option<Saved> {
    ((saved.rect.height > saved.rect.width) == tall).then_some(saved)
}

/// The monitor a window is on: the one that shows the most of it.
pub fn monitor_of(r: Rect, monitors: &[Monitor]) -> usize {
    let shared = |a: Rect| i64::from((r.x + r.width).min(a.x + a.width) - r.x.max(a.x)).max(0) * i64::from((r.y + r.height).min(a.y + a.height) - r.y.max(a.y)).max(0);
    (0..monitors.len()).rev().max_by_key(|&i| shared(monitors[i].area)).unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn screen(x: i32, y: i32, width: i32, height: i32) -> Monitor {
        Monitor { area: Rect { x, y, width, height }, scale: 1.0 }
    }

    #[test]
    fn comes_back_where_it_was_if_a_monitor_is_there() {
        let two = [screen(0, 0, 1920, 1040), screen(1920, 0, 2560, 1400)];
        let text = r#"{"bounds":{"x":2000,"y":62,"width":1280,"height":900},"maximized":true}"#;
        assert_eq!(read(text, &two, true), Some(Saved { rect: Rect { x: 2000, y: 62, width: 1280, height: 900 }, maximized: true }));
        assert_eq!(read(text, &two[..1], true), None);
        for bad in ["", "{}", r#"{"bounds":{"width":1280,"height":900}}"#, r#"{"bounds":{"x":0,"y":0,"width":12,"height":9}}"#, r#"{"bounds":{"x":1e300,"y":0,"width":1200,"height":900}}"#] {
            assert_eq!(read(bad, &two, true), None, "{bad}");
        }
    }

    #[test]
    fn turns_the_old_apps_points_into_pixels_and_keeps_its_own_exactly() {
        let one = [Monitor { area: Rect { x: 0, y: 0, width: 2880, height: 1700 }, scale: 1.5 }];
        let old = read(r#"{"bounds":{"x":100,"y":50,"width":1201,"height":800},"maximized":false}"#, &one, false).unwrap();
        assert_eq!(old.rect, Rect { x: 150, y: 75, width: 1802, height: 1200 });
        let text = write(old, 1.5, false);
        assert_eq!(read(&text, &one, false), Some(old));
        let v: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(v["bounds"]["width"], 1201.0);
    }

    #[test]
    fn a_popout_takes_another_monitor() {
        let two = [screen(0, 0, 1920, 1040), screen(-2560, 0, 2560, 1400)];
        assert_eq!(popout(0, &two, true), Some(Saved { rect: Rect { x: -1830, y: 290, width: 1100, height: 820 }, maximized: true }));
        assert_eq!(popout(1, &two, true).unwrap().rect.x, 410);
        assert!(!popout(0, &two[..1], true).unwrap().maximized);
        assert_eq!(popout(0, &[], true), None);
    }

    #[test]
    fn the_picture_has_the_videos_shape() {
        let big = [screen(0, 0, 100, 100), screen(1920, 0, 2560, 1400)];
        assert_eq!(picture(false, 0, &big), Some(Rect { x: 2240, y: 160, width: 1920, height: 1080 }));
        let tall = picture(true, 0, &[screen(0, 0, 1920, 1040)]).unwrap();
        assert!((f64::from(tall.width) / f64::from(tall.height) - 9.0 / 16.0).abs() < 0.01 && tall.height < 1040);
        let wide = Saved { rect: Rect { x: 10, y: 20, width: 1600, height: 930 }, maximized: false };
        assert_eq!(picture_again(wide, false), Some(wide));
        assert_eq!(picture_again(wide, true), None);
    }

    #[test]
    fn knows_its_monitor() {
        let two = [screen(0, 0, 1920, 1040), screen(1920, 0, 2560, 1400)];
        assert_eq!(monitor_of(Rect { x: 1800, y: 0, width: 800, height: 600 }, &two), 1);
        assert_eq!(monitor_of(Rect { x: 9000, y: 0, width: 800, height: 600 }, &two), 0);
    }
}
