// Storm Central's installer: StormCentral-Setup-<version>.exe, with the app in it. The Electron app's updater starts it with
// `--updated /S [--force-run]`, as it did electron-builder's, and so does the new app itself.
#include "install.h"
#include "pages.h"
#include "resources.h"
#include "win.h"
#include <atomic>
#include <commctrl.h>
#include <format>
#include <objbase.h>
#include <thread>

using namespace storm;
using install::Trouble;

namespace {
/// A small window while it works: most of the time it's gone before anybody can read it, but WebView2 can take minutes.
void wait_with_window(const std::atomic<bool>& done, bool spanish) {
    TASKDIALOGCONFIG c{};
    c.cbSize = sizeof c;
    c.dwFlags = TDF_SHOW_MARQUEE_PROGRESS_BAR | TDF_CALLBACK_TIMER | TDF_SIZE_TO_CONTENT;
    c.dwCommonButtons = TDCBF_CANCEL_BUTTON;
    c.pszWindowTitle = L"Storm Central";
    c.pszMainInstruction = spanish ? L"Instalando Storm Central…" : L"Installing Storm Central…";
    c.lpCallbackData = reinterpret_cast<LONG_PTR>(&done);
    c.pfCallback = [](HWND h, UINT what, WPARAM, LPARAM, LONG_PTR data) -> HRESULT {
        const bool is_done = *reinterpret_cast<const std::atomic<bool>*>(data);
        if (what == TDN_CREATED) SendMessageW(h, TDM_SET_PROGRESS_BAR_MARQUEE, TRUE, 0);
        if (what == TDN_TIMER && is_done) PostMessageW(h, TDM_CLICK_BUTTON, IDCANCEL, 0);
        // There's nothing to stop halfway.
        return what == TDN_BUTTON_CLICKED && !is_done ? S_FALSE : S_OK;
    };
    TaskDialogIndirect(&c, nullptr, nullptr, nullptr);
}

void sorry(const Trouble& t, bool spanish, bool was_there) {
    const auto say = [&](std::string_view en, std::string_view es) { return spanish ? es : en; };
    std::string text(
        t.what == Trouble::NoWebView ? say("Storm Central needs Microsoft Edge WebView2, which couldn't be installed. Check your internet connection and run this again, or get it from Microsoft first: https://developer.microsoft.com/microsoft-edge/webview2/", "Storm Central necesita Microsoft Edge WebView2, que no se pudo instalar. Revisa tu conexión a internet y ejecuta esto de nuevo, u obtenlo antes de Microsoft: https://developer.microsoft.com/microsoft-edge/webview2/")
        : t.what == Trouble::DoesntStart ? say("The new version doesn't start on this PC, so it wasn't installed.", "La versión nueva no se inicia en este PC, así que no se instaló.")
                                         : say("Storm Central couldn't be put in its folder. Close it and run this again.", "No se pudo colocar Storm Central en su carpeta. Ciérralo y ejecuta esto de nuevo."));
    if (was_there) text += say("\n\nThe version you have is still there and works.", "\n\nLa versión que tienes sigue ahí y funciona.");
    if (!t.why.empty()) text += "\n\n(" + t.why + ")";
    MessageBoxW(nullptr, win::wide(text).c_str(), L"Storm Central", MB_OK | MB_ICONWARNING | MB_SETFOREGROUND);
}
}

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {
    const auto args = win::arguments();
    const bool silent = win::has(args, "/S"), updated = win::has(args, "--updated"), open = !silent || win::has(args, "--force-run");
    // One at a time, by the name electron-builder's installer has as well.
    const win::Handle one(CreateMutexW(nullptr, TRUE, install::PRODUCT));
    if (GetLastError() == ERROR_ALREADY_EXISTS) return 1;
    const auto app = win::resource(RES_APP);
    if (app.empty()) return 3;
    const Log log(win::roaming_dir() / L"StormCentral" / L"logs" / L"main.log");
    const bool spanish = pages::is_spanish(win::language());

    std::expected<void, Trouble> went;
    std::atomic<bool> done = false;
    std::thread work([&] {
        const HRESULT com = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
        went = install::install(app, win::resource(RES_PICTURE), STORM_VERSION, log);
        if (SUCCEEDED(com)) CoUninitialize();
        done = true;
    });
    if (!silent) {
        // A quick one needs no window.
        for (int i = 0; i < 15 && !done; i++) Sleep(100);
        if (!done) wait_with_window(done, spanish);
    }
    work.join();
    const auto exe = install::place() / install::PROGRAM;
    std::error_code e;
    const bool is_there = fs::exists(exe, e);
    if (!went) {
        constexpr const char* names[] = {"no WebView2", "it doesn't start", "its folder"};
        log.say(std::format("setup: {} {}", names[went.error().what], went.error().why));
        if (!silent) sorry(went.error(), spanish, is_there);
    }
    // Whoever was asked to restart gets an app back, the old one if need be.
    if (!open || !is_there || (!went && !updated)) return went ? 0 : 2;
    if (!went) install::wait_until_ended(std::chrono::seconds(15));
    win::start(exe, updated ? L"--updated" : L"");
    return went ? 0 : 2;
}
