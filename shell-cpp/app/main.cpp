#include "app.h"
#include "dialog.h"
#include "install.h"
#include "login.h"
#include "resources.h"
#include "win.h"
#include "words.h"
#include <format>
#include <shobjidl.h>
#include <winrt/base.h>

using namespace storm;

#ifdef STORM_TESTS
namespace storm {
void listen_for_tests(const Loop::To& to);
}
#endif

namespace {
/// The address this was built for. A test brings a small site of its own.
std::string site() {
#ifdef STORM_TESTS
    if (const auto at = win::environment(L"STORM_SITE")) return win::narrow(*at);
#endif
    return STORM_URL;
}

/// For the installer, before it lets go of the old app: this program starts here, and WebView2 answers it.
bool self_test() {
    bool is = false;
    const auto dir = win::temp_dir() / std::format(L"storm-central-test-{}", GetCurrentProcessId());
    {
        const Window window({}, {[] {}, [] {}, [] {}, [](SIZE) {}, [] {}, [] {}});
        std::shared_ptr<View> view;
        View::Look look;
        look.folder = dir;
        View::Heard h;
        // The loop below isn't the app's: these run in the middle of it, and only end it.
        const DWORD here = GetCurrentThreadId();
        h.ready = [&](HRESULT r) { SUCCEEDED(r) ? view->show_page("<script>chrome.webview.postMessage(String(1+1))</script>") : PostQuitMessage(0); };
        h.failed = [](const std::string&, const std::string&) {};
        h.gone = [here](bool, const std::string&) { PostThreadMessageW(here, WM_QUIT, 0, 0); };
        h.message = [&](const std::string&, const std::string& text) { is = text == "2", PostQuitMessage(0); };
        const UINT_PTR end = SetTimer(nullptr, 0, 60'000, [](HWND, UINT, UINT_PTR, DWORD) { PostQuitMessage(0); });
        view = View::open(window.get(), std::move(look), std::move(h));
        MSG m;
        while (GetMessageW(&m, nullptr, 0, 0) > 0) TranslateMessage(&m), DispatchMessageW(&m);
        KillTimer(nullptr, end);
    }
    std::error_code e;
    fs::remove_all(dir, e);
    return is;
}

int run(const StartWords& args) {
    if (win::has(args, "--self-test")) return self_test() ? 0 : 1;
    // The second is how electron-builder's installer asks the version it finds to go (somebody went back to an old one).
    const auto is = [&](std::string_view word) { return std::ranges::any_of(args, [&](const auto& a) { return a.starts_with(word); }); };
    if (win::has(args, "--uninstall") || is("_?=")) return install::uninstall(win::has(args, "/S")), 0;
    if (args.size() == 2 && args[0] == "--back") return install::back(from_utf8(args[1])), 0;

    const auto at = Folder::here();
    Loop loop;
    const bool first = claim(at.data, args, [to = loop.to()](StartWords words) { to([words](App& a) { a.again(words); }); });
    // Asked to quit, and nothing runs.
    if (!first || win::has(args, "--quit")) return 0;

    const Log log(at.logs / L"main.log");
    const auto home = address::Home::of(site(), STORM_BACKUP_URL);
    if (!home) return 1;
    const auto version = web_view_version();
    log.say(std::format("Storm Central {} starting ({}, WebView2 {})", STORM_VERSION, home->url(), version.empty() ? "missing" : version));
    if (version.empty()) {
        const auto& w = words();
        if (ask(nullptr, w.no_view, w.no_view_why, w.get_view, w.cancel)) open_in_browser("https://developer.microsoft.com/microsoft-edge/webview2/consumer/");
        return 0;
    }
    if (!login::from_store()) {
        // Named to Windows before the first window: a taskbar button and a notification take their name and picture from it.
        SetCurrentProcessExplicitAppUserModelID(install::APP_ID);
        install::introduce(win::resource(RES_PICTURE));
        if (install::started(log)) return 0;
    }
    App app(loop, *home, at, log);
#ifdef STORM_TESTS
    listen_for_tests(loop.to());
#endif
    loop.to()([hidden = win::has(args, "--hidden") && !is("stormcentral:")](App& a) { a.start(hidden); });
    loop.run(app);
    app.end();
    return 0;
}
}

int WINAPI wWinMain(HINSTANCE, HINSTANCE, PWSTR, int) {
    winrt::init_apartment(winrt::apartment_type::single_threaded);
    const int code = run(win::arguments());
    // At once: threads that wait for the network, for the next start or for the time to pass aren't waited for.
    TerminateProcess(GetCurrentProcess(), static_cast<UINT>(code));
    return code;
}
