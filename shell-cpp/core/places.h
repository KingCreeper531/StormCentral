// Where windows open: where they were, if a monitor is still there; else pop-outs on another monitor than the workspace's
// (that's what they're popped out for), and Broadcast mode's picture in the picture's shape. All of it in pixels.
#pragma once
#include <optional>
#include <span>
#include <string>
#include <string_view>

namespace storm::places {
struct Rect {
    int x = 0, y = 0, width = 0, height = 0;
    bool operator==(const Rect&) const = default;
};
/// The part of a monitor windows may cover, and how many pixels one of its points has.
struct Monitor {
    Rect area;
    double scale = 1;
};
struct Saved {
    Rect rect;
    bool maximized = false;
    bool operator==(const Saved&) const = default;
};

/// Reads a saved place. The old app wrote `bounds` in points; `at` is ours, in pixels.
std::optional<Saved> read(std::string_view text, std::span<const Monitor> monitors);
/// With `bounds` too, for the old app, should it come back.
std::string write(const Saved& s, double scale);

/// The main window the first time.
Rect first(const Monitor& m);
/// A window for reading: a pop-out where there's one monitor only, or an outside page.
Rect reading(const Monitor& m, int height);
/// A pop-out's first place: filling a monitor other than the workspace's, or beside it when there's only one.
std::optional<Saved> popout(size_t home, std::span<const Monitor> monitors);
/// The picture's first place, and how large its page is: the size of the video, or as large as the monitor has room for.
std::optional<Rect> picture(bool tall, size_t home, std::span<const Monitor> monitors);
/// The picture's last place, unless it had the other shape by then: wide or vertical can be switched while it's open.
std::optional<Saved> picture_again(std::optional<Saved> saved, bool tall);
/// The monitor a window is on: the one that shows the most of it.
size_t monitor_of(const Rect& r, std::span<const Monitor> monitors);
}
