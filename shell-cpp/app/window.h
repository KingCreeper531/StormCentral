// A window of the app's, with a web view in it that's as large as the window is.
#pragma once
#include "files.h"
#include "pages.h"
#include "places.h"
#include <functional>
#include <memory>
#include <vector>
#include <windows.h>

namespace storm {
/// The main one first.
std::vector<places::Monitor> monitors();

class Window {
public:
    struct Look {
        std::optional<places::Rect> at;
        /// In points.
        SIZE least{};
        pages::Color back;
    };
    /// Called by Windows at any time: they only pass it on.
    struct Heard {
        std::function<void()> close, moved, shown_again;
        /// Its inside has this size now. At once, so that the page keeps up with the mouse.
        std::function<void(SIZE)> sized;
        std::function<void()> focus;
        /// It's somewhere else on the screen: menus of the page go by that.
        std::function<void()> placed;
    };
    Window(const Look& look, Heard heard);
    ~Window();
    Window(const Window&) = delete;
    Window& operator=(const Window&) = delete;

    HWND get() const { return window_; }
    /// Where it is, and how large it is inside: what's kept, and what `Look::at` means.
    places::Rect rect() const;
    SIZE inside() const;
    double scale() const { return GetDpiForWindow(window_) / 96.0; }
    std::string title() const;
    void title(std::string_view text);

    bool is_visible() const { return IsWindowVisible(window_); }
    bool is_minimized() const { return IsIconic(window_); }
    bool is_maximized() const { return IsZoomed(window_); }
    bool is_full_screen() const { return before_.has_value(); }
    bool is_in_front() const { return GetForegroundWindow() == window_; }

    /// `maximized`: when it's shown for the first time. Later it comes back as it was.
    void show(bool maximized = false);
    void hide() { ShowWindow(window_, SW_HIDE); }
    void to_front();
    void full_screen(bool on);

private:
    static LRESULT CALLBACK hear(HWND w, UINT what, WPARAM a, LPARAM b);
    std::optional<LRESULT> on(UINT what, WPARAM a, LPARAM b);
    void follow_theme();

    SIZE least_;
    Heard heard_;
    HWND window_ = nullptr;
    struct FreeBrush { void operator()(HBRUSH b) const { DeleteObject(b); } };
    std::unique_ptr<std::remove_pointer_t<HBRUSH>, FreeBrush> back_;
    bool was_shown_ = false;
    struct Before {
        LONG_PTR style;
        WINDOWPLACEMENT at;
    };
    /// How it was before it filled the screen.
    std::optional<Before> before_;
};

/// A window's place, and the file it's kept in.
class Place {
public:
    explicit Place(fs::path file) : file_(std::move(file)) {}
    std::optional<places::Saved> read() const;
    /// After every move: the place it has when it isn't filling the screen.
    void note(const Window& w);
    void write(const Window& w);

private:
    fs::path file_;
    std::optional<places::Saved> now_, written_;
};
}
