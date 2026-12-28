// A window and the one web view in it, which goes with it.
#pragma once
#include "loop.h"
#include "view.h"
#include "window.h"

namespace storm {
/// Counts up: a window that's gone is never taken for another.
using WindowId = uint64_t;
WindowId next_window_id();

class Frame {
public:
    Frame(const Loop::To& to, const Window::Look& look, fs::path place_file);
    /// The web view first: its window is what it draws in.
    ~Frame() { view.reset(); }

    const WindowId id = next_window_id();
    std::shared_ptr<View> view;
    Place place;
    Window window;
};

/// F11, which is the app's to do.
bool full_screen_key(const std::shared_ptr<View>& view, UINT key);
/// What `window.ipc` is for the scripts of ours in a page (shell/core/src/bridge.js), and only in its uppermost frame.
inline constexpr const char* IPC = "if(window.top===window)Object.defineProperty(window,'ipc',{value:Object.freeze({postMessage:s=>window.chrome.webview.postMessage(s)})});";
/// The page of the shell's own that `show_page` shows, by the address WebView2 gives it.
bool is_own_page(std::string_view url);
}
