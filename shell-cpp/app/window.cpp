#include "window.h"
#include "loop.h"
#include "win.h"
#include <algorithm>
#include <dwmapi.h>
#include <shellscalingapi.h>

namespace storm {
namespace {
constexpr DWORD STYLE = WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN;

double scale_of(HMONITOR m) {
    UINT x = 96, y = 96;
    GetDpiForMonitor(m, MDT_EFFECTIVE_DPI, &x, &y);
    return x / 96.0;
}
/// With its border and title.
SIZE outside(int width, int height, double scale) {
    RECT r{0, 0, width, height};
    AdjustWindowRectExForDpi(&r, STYLE, FALSE, 0, static_cast<UINT>(scale * 96));
    return {r.right - r.left, r.bottom - r.top};
}
places::Rect as_rect(const RECT& r) { return {r.left, r.top, r.right - r.left, r.bottom - r.top}; }
}

std::vector<places::Monitor> monitors() {
    struct Found {
        bool main;
        places::Monitor is;
    };
    std::vector<Found> all;
    EnumDisplayMonitors(nullptr, nullptr, [](HMONITOR m, HDC, RECT*, LPARAM to) {
        MONITORINFO i{};
        i.cbSize = sizeof i;
        if (GetMonitorInfoW(m, &i)) reinterpret_cast<std::vector<Found>*>(to)->push_back({(i.dwFlags & MONITORINFOF_PRIMARY) != 0, {as_rect(i.rcWork), scale_of(m)}});
        return TRUE;
    }, reinterpret_cast<LPARAM>(&all));
    std::ranges::stable_sort(all, std::greater(), &Found::main);
    std::vector<places::Monitor> out;
    for (const auto& f : all) out.push_back(f.is);
    return out;
}

Window::Window(const Look& look, Heard heard) : least_(look.least), heard_(std::move(heard)), back_(CreateSolidBrush(RGB(look.back.r, look.back.g, look.back.b))) {
    static const ATOM kind = window_class(L"StormCentral.Window", hear);
    int x = CW_USEDEFAULT, y = CW_USEDEFAULT, width = CW_USEDEFAULT, height = CW_USEDEFAULT;
    if (look.at) {
        const RECT r{look.at->x, look.at->y, look.at->x + look.at->width, look.at->y + look.at->height};
        const SIZE all = outside(look.at->width, look.at->height, scale_of(MonitorFromRect(&r, MONITOR_DEFAULTTONEAREST)));
        x = r.left, y = r.top, width = all.cx, height = all.cy;
    }
    // Windows calls `hear` before this has the handle: it's set there.
    CreateWindowExW(0, MAKEINTATOM(kind), L"Storm Central", STYLE, x, y, width, height, nullptr, nullptr, GetModuleHandleW(nullptr), this);
    follow_theme();
}
Window::~Window() {
    if (!window_) return;
    SetWindowLongPtrW(window_, GWLP_USERDATA, 0);
    DestroyWindow(window_);
}

LRESULT CALLBACK Window::hear(HWND w, UINT what, WPARAM a, LPARAM b) {
    if (what == WM_NCCREATE) {
        auto* me = static_cast<Window*>(reinterpret_cast<const CREATESTRUCTW*>(b)->lpCreateParams);
        me->window_ = w;
        SetWindowLongPtrW(w, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(me));
    }
    auto* me = reinterpret_cast<Window*>(GetWindowLongPtrW(w, GWLP_USERDATA));
    const auto answer = me ? me->on(what, a, b) : std::nullopt;
    return answer ? *answer : DefWindowProcW(w, what, a, b);
}

std::optional<LRESULT> Window::on(UINT what, WPARAM a, LPARAM b) {
    switch (what) {
    case WM_CLOSE:
        heard_.close();
        return 0;
    case WM_SIZE:
        if (a != SIZE_MINIMIZED) heard_.sized(inside());
        heard_.moved();
        return 0;
    case WM_MOVE:
        heard_.placed();
        heard_.moved();
        return 0;
    case WM_SETFOCUS:
        heard_.focus();
        return 0;
    case WM_ACTIVATE:
        if (LOWORD(a) != WA_INACTIVE) heard_.shown_again();
        break;
    case WM_GETMINMAXINFO: {
        // Before the window has its size Windows asks as well.
        const double k = window_ ? scale() : 1;
        const SIZE least = outside(static_cast<int>(least_.cx * k), static_cast<int>(least_.cy * k), k);
        reinterpret_cast<MINMAXINFO*>(b)->ptMinTrackSize = {least.cx, least.cy};
        return 0;
    }
    case WM_DPICHANGED: {
        const auto r = as_rect(*reinterpret_cast<const RECT*>(b));
        SetWindowPos(window_, nullptr, r.x, r.y, r.width, r.height, SWP_NOZORDER | SWP_NOACTIVATE);
        return 0;
    }
    case WM_ERASEBKGND: {
        RECT r{};
        GetClientRect(window_, &r);
        FillRect(reinterpret_cast<HDC>(a), &r, back_.get());
        return 1;
    }
    case WM_SETTINGCHANGE:
        follow_theme();
        break;
    default: break;
    }
    return {};
}

/// The title in the dark where the person has Windows' programs so.
void Window::follow_theme() {
    DWORD light = 1, size = sizeof light;
    RegGetValueW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize", L"AppsUseLightTheme", RRF_RT_REG_DWORD, nullptr, &light, &size);
    const BOOL dark = !light;
    DwmSetWindowAttribute(window_, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark, sizeof dark);
}

places::Rect Window::rect() const {
    RECT r{};
    GetWindowRect(window_, &r);
    const SIZE in = inside();
    return {r.left, r.top, in.cx, in.cy};
}
SIZE Window::inside() const {
    RECT r{};
    GetClientRect(window_, &r);
    return {r.right, r.bottom};
}
std::string Window::title() const {
    std::wstring t(256, L'\0');
    t.resize(static_cast<size_t>(std::max(0, GetWindowTextW(window_, t.data(), static_cast<int>(t.size())))));
    return win::narrow(t);
}
void Window::title(std::string_view text) { SetWindowTextW(window_, win::wide(text).c_str()); }

void Window::show(bool maximized) {
    const bool first = !std::exchange(was_shown_, true);
    ShowWindow(window_, first && maximized ? SW_SHOWMAXIMIZED : is_minimized() ? SW_RESTORE : SW_SHOW);
}

void Window::to_front() {
    show();
    if (SetForegroundWindow(window_) && is_in_front()) return;
    // Windows lets a program come forward that somebody has just pressed a key for; a click on a notification doesn't count.
    INPUT alt[2]{};
    for (auto& i : alt) i.type = INPUT_KEYBOARD, i.ki.wVk = VK_MENU, i.ki.dwFlags = KEYEVENTF_EXTENDEDKEY;
    alt[1].ki.dwFlags |= KEYEVENTF_KEYUP;
    SendInput(2, alt, sizeof(INPUT));
    SetForegroundWindow(window_);
}

void Window::full_screen(bool on) {
    if (on == is_full_screen()) return;
    if (!on) {
        SetWindowLongPtrW(window_, GWL_STYLE, (before_->style & ~static_cast<LONG_PTR>(WS_VISIBLE)) | (is_visible() ? WS_VISIBLE : 0));
        SetWindowPlacement(window_, &before_->at);
        SetWindowPos(window_, nullptr, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED);
        before_.reset();
        return;
    }
    Before b{GetWindowLongPtrW(window_, GWL_STYLE), {}};
    b.at.length = sizeof b.at;
    MONITORINFO m{};
    m.cbSize = sizeof m;
    if (!GetWindowPlacement(window_, &b.at) || !GetMonitorInfoW(MonitorFromWindow(window_, MONITOR_DEFAULTTONEAREST), &m)) return;
    before_ = b;
    const auto r = as_rect(m.rcMonitor);
    SetWindowLongPtrW(window_, GWL_STYLE, b.style & ~static_cast<LONG_PTR>(WS_OVERLAPPEDWINDOW));
    SetWindowPos(window_, HWND_TOP, r.x, r.y, r.width, r.height, SWP_FRAMECHANGED);
}

std::optional<places::Saved> Place::read() const { return places::read(read_file(file_).value_or(""), monitors()); }

void Place::note(const Window& w) {
    if (!w.is_visible() || w.is_minimized() || w.is_full_screen()) return;
    if (!w.is_maximized()) {
        now_ = {w.rect(), false};
        return;
    }
    if (!now_) now_ = read();
    now_ = {now_ ? now_->rect : w.rect(), true};
}
void Place::write(const Window& w) {
    note(w);
    if (now_ && now_ != written_ && write_whole(file_, places::write(*now_, w.scale()))) written_ = now_;
}
}
