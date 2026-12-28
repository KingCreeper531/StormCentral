// The window with another site's page: the page, and above it a bar of ours with its address, a way back and a button for the
// person's own browser. The page gets nothing of the app: no bridge, a store of its own that's gone when the window closes,
// no permissions and no downloads, https only, and no way to this computer or the home network, where the app's own server
// can answer. The bar is a page without scripts; its buttons are links that are caught here.
#pragma once
#include "frame.h"

namespace storm {
class Outside {
public:
    Outside(address::OutsideRequest asked, const std::optional<places::Rect>& beside, const Log& log, Loop::To to);
    ~Outside();
    Outside(const Outside&) = delete;
    Outside& operator=(const Outside&) = delete;

    const WindowId id = next_window_id();
    const Window& window() const { return window_; }
    /// Another page in the window that's already there.
    void go(address::OutsideRequest asked);

private:
    void open_bar();
    void open_page();
    template <class F> auto send(F f) const;
    /// One of the bar's buttons. True when the window is to close.
    bool pressed(std::string_view what);
    void came(const std::string& url);
    void failed(const std::string& why);
    void load();
    /// The bar says what's there now.
    void show();
    void fit(SIZE s);

    address::OutsideRequest asked_;
    /// The page on screen; none while the first one is on its way.
    std::optional<std::string> at_;
    bool failed_ = false, page_shown_ = false;
    Log log_;
    Loop::To to_;
    std::shared_ptr<View> bar_, page_;
    Window window_;
};
}
