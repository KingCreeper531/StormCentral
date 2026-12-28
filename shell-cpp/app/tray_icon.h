// The icon beside the clock: the temperature that the page draws, and the way back to a window that's out of sight.
#pragma once
#include "loop.h"
#include "picture.h"
#include "tray.h"

namespace storm {
class TrayIcon {
public:
    /// `on` gets what's picked: "open" also for a click on the icon.
    TrayIcon(Loop& loop, std::function<void(std::string)> on);
    ~TrayIcon();
    TrayIcon(const TrayIcon&) = delete;
    TrayIcon& operator=(const TrayIcon&) = delete;
    /// Windows took it.
    bool is_there() const { return there_; }
    void set(const tray::Status& s);

private:
    bool hear(UINT what, WPARAM a, LPARAM b);
    void menu(POINT at);
    bool tell(DWORD what);
    void draw();

    Loop& loop_;
    std::function<void(std::string)> on_;
    /// Said by Windows' taskbar when it starts anew, and has forgotten every icon.
    const UINT taskbar_;
    tray::Status shown_;
    Icon icon_;
    bool there_ = false;
};
}
