#include "tray_icon.h"
#include "resources.h"
#include "win.h"
#include "words.h"
#include <algorithm>
#include <shellapi.h>
#include <windowsx.h>

namespace storm {
namespace {
constexpr UINT WM_ICON = WM_APP + 1;
struct Item {
    const char* id;
    const char* Words::*text;
};
constexpr Item ITEMS[] = {{"open", &Words::open}, {"check", &Words::check}, {"notes", &Words::notes}, {"logs", &Words::logs}, {"licenses", &Words::licenses}, {"about", &Words::about}, {"quit", &Words::quit}};
}

TrayIcon::TrayIcon(Loop& loop, std::function<void(std::string)> on) : loop_(loop), on_(std::move(on)), taskbar_(RegisterWindowMessageW(L"TaskbarCreated")) {
    loop_.on_message = [this](UINT what, WPARAM a, LPARAM b) { return hear(what, a, b); };
    draw();
    there_ = tell(NIM_ADD);
}
TrayIcon::~TrayIcon() {
    loop_.on_message = {};
    tell(NIM_DELETE);
}

void TrayIcon::draw() {
    const auto size = static_cast<UINT>(std::max(16, GetSystemMetricsForDpi(SM_CXSMICON, GetDpiForSystem())));
    icon_ = shown_.icon ? icon_of(*shown_.icon, size) : nullptr;
    if (!icon_) icon_ = icon_of(win::resource(RES_TRAY), size);
}

bool TrayIcon::tell(DWORD what) {
    NOTIFYICONDATAW d{};
    d.cbSize = sizeof d;
    d.hWnd = loop_.window();
    d.uID = 1;
    d.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP | NIF_SHOWTIP;
    d.uCallbackMessage = WM_ICON;
    d.hIcon = icon_.get();
    wcsncpy_s(d.szTip, win::wide(tray::tooltip(shown_, ARRAYSIZE(d.szTip) - 1)).c_str(), _TRUNCATE);
    const bool is = Shell_NotifyIconW(what, &d);
    if (is && what == NIM_ADD) {
        d.uVersion = NOTIFYICON_VERSION_4;
        Shell_NotifyIconW(NIM_SETVERSION, &d);
    }
    return is;
}

void TrayIcon::set(const tray::Status& s) {
    if (s == shown_) return;
    const bool drawn = s.icon != shown_.icon;
    shown_ = s;
    if (drawn) draw();
    tell(NIM_MODIFY);
}

bool TrayIcon::hear(UINT what, WPARAM a, LPARAM b) {
    if (what == taskbar_) return there_ = tell(NIM_ADD), true;
    if (what != WM_ICON) return false;
    switch (LOWORD(b)) {
    case NIN_SELECT:
    case NIN_KEYSELECT: on_("open"); break;
    case WM_CONTEXTMENU: menu({GET_X_LPARAM(a), GET_Y_LPARAM(a)}); break;
    default: break;
    }
    return true;
}

void TrayIcon::menu(POINT at) {
    struct Free { void operator()(HMENU m) const { DestroyMenu(m); } };
    const std::unique_ptr<std::remove_pointer_t<HMENU>, Free> all(CreatePopupMenu());
    // Belongs to the menu it's put into.
    const HMENU help = CreatePopupMenu();
    const auto add = [](HMENU to, size_t i) { AppendMenuW(to, MF_STRING, i + 1, win::wide(words().*ITEMS[i].text).c_str()); };
    add(all.get(), 0);
    add(all.get(), 1);
    for (size_t i = 2; i < 6; i++) add(help, i);
    AppendMenuW(all.get(), MF_POPUP, reinterpret_cast<UINT_PTR>(help), win::wide(words().help).c_str());
    AppendMenuW(all.get(), MF_SEPARATOR, 0, nullptr);
    add(all.get(), 6);
    // Else it stays when somebody presses elsewhere.
    SetForegroundWindow(loop_.window());
    const auto picked = static_cast<size_t>(TrackPopupMenuEx(all.get(), TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON, at.x, at.y, loop_.window(), nullptr));
    if (picked && picked <= std::size(ITEMS)) on_(ITEMS[picked - 1].id);
}
}
