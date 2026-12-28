#include "install.h"
#include "http.h"
#include "moving.h"
#include "pages.h"
#include "registry.h"
#include "win.h"
#include <algorithm>
#include <chrono>
#include <format>
#include <propvarutil.h>
#include <shlobj.h>
#include <thread>
#include <tlhelp32.h>
#include <vector>
#include <wrl/client.h>

// The property's name itself, and not only that there is one.
#include <initguid.h>
#include <propkey.h>

namespace storm::install {
using namespace std::chrono_literals;
using Clock = std::chrono::steady_clock;
using Microsoft::WRL::ComPtr;

namespace {
constexpr const wchar_t* LINK = L"Storm Central.lnk";
constexpr const wchar_t* RUN = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";
constexpr const wchar_t* RUN_ONCE = L"Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce";
constexpr const wchar_t* LINKS = L"Software\\Classes\\stormcentral";
const std::wstring OURS = std::wstring(L"Software\\") + PRODUCT;
const std::wstring LISTED = std::wstring(L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\") + PRODUCT;
const std::wstring NAMED = std::wstring(L"Software\\Classes\\AppUserModelId\\") + APP_ID;

std::optional<fs::path> folder(const KNOWNFOLDERID& id) {
    wchar_t* made = nullptr;
    const HRESULT is = SHGetKnownFolderPath(id, KF_FLAG_CREATE, nullptr, &made);
    const std::unique_ptr<wchar_t, win::FreeIt> path(made);
    return SUCCEEDED(is) ? std::optional<fs::path>(path.get()) : std::nullopt;
}
Folders folders() { return Folders::beside(place(), PROGRAM); }
bool same(const fs::path& a, const fs::path& b) { return CompareStringOrdinal(a.c_str(), -1, b.c_str(), -1, TRUE) == CSTR_EQUAL; }
bool begins(const std::wstring& s, const std::wstring& with) { return s.size() >= with.size() && CompareStringOrdinal(s.c_str(), static_cast<int>(with.size()), with.c_str(), static_cast<int>(with.size()), TRUE) == CSTR_EQUAL; }
bool is_there(const fs::path& p) {
    std::error_code e;
    return fs::exists(p, e);
}
void gone(const fs::path& p) {
    std::error_code e;
    fs::remove_all(p, e);
}
bool is_electron(const fs::path& dir) { return is_there(dir / L"resources" / L"app.asar"); }
fs::path cmd() { return win::environment(L"SystemRoot").value_or(L"C:\\Windows") + L"\\System32\\cmd.exe"; }

// ─── Processes ───

/// What runs from a folder, except this very program.
std::vector<win::Handle> running(const fs::path& dir) {
    std::vector<win::Handle> all;
    const win::Handle list = win::handle(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0));
    if (!list) return all;
    PROCESSENTRY32W e{};
    e.dwSize = sizeof e;
    for (BOOL more = Process32FirstW(list.get(), &e); more; more = Process32NextW(list.get(), &e)) {
        if (e.th32ProcessID == GetCurrentProcessId()) continue;
        win::Handle p(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE | SYNCHRONIZE, FALSE, e.th32ProcessID));
        std::wstring name(1024, L'\0');
        auto size = static_cast<DWORD>(name.size());
        if (p && QueryFullProcessImageNameW(p.get(), 0, name.data(), &size) && begins(name.substr(0, size), dir.wstring() + L"\\")) all.push_back(std::move(p));
    }
    return all;
}

/// Asks the Electron app to quit as Windows does at sign-out: closing its window would only put it in the tray. It writes its
/// browser's storage down when it quits, and that can be a minute behind (Chromium saves its writes up): ended the hard way,
/// a place somebody has just chosen wouldn't come along.
void ask_to_quit(const fs::path& dir) {
    struct Ask {
        std::vector<DWORD> of;
        std::vector<HWND> windows;
    } ask;
    for (const auto& p : running(dir)) ask.of.push_back(GetProcessId(p.get()));
    EnumWindows([](HWND w, LPARAM to) {
        auto& a = *reinterpret_cast<Ask*>(to);
        DWORD id = 0;
        GetWindowThreadProcessId(w, &id);
        if (std::ranges::find(a.of, id) != a.of.end()) a.windows.push_back(w);
        return TRUE;
    }, reinterpret_cast<LPARAM>(&ask));
    for (const UINT what : {WM_QUERYENDSESSION, WM_CLOSE})
        for (const HWND w : ask.windows) SendMessageTimeoutW(w, what, 0, 0, SMTO_ABORTIFHUNG, 3000, nullptr);
}

bool ends_within(const fs::path& dir, std::chrono::seconds patience) {
    for (const auto end = Clock::now() + patience; !running(dir).empty(); std::this_thread::sleep_for(250ms))
        if (Clock::now() >= end) return false;
    return true;
}
/// Waits for the app to end; one that doesn't in time is ended.
void stop(const fs::path& dir, std::chrono::seconds patience) {
    if (ends_within(dir, patience)) return;
    // Again for children of theirs that were just starting.
    for (const auto end = Clock::now() + 20s; Clock::now() < end; std::this_thread::sleep_for(300ms)) {
        const auto all = running(dir);
        if (all.empty()) return;
        for (const auto& p : all) TerminateProcess(p.get(), 0), WaitForSingleObject(p.get(), 5000);
    }
}

// ─── WebView2 ───

bool has_web_view() {
    const std::wstring key = L"Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    const auto there = [&](HKEY from, const wchar_t* below) {
        const auto version = registry::text(below + key, L"pv", from);
        return version && !version->empty() && *version != L"0.0.0.0";
    };
    return there(HKEY_LOCAL_MACHINE, L"SOFTWARE\\WOW6432Node\\") || there(HKEY_LOCAL_MACHINE, L"SOFTWARE\\") || there(HKEY_CURRENT_USER, L"Software\\");
}

/// Microsoft's own small installer, from Microsoft, for this person only. About 150 MB come down with it.
std::expected<void, std::string> get_web_view() {
    const auto got = http::Client("StormCentral").get({.url = "https://go.microsoft.com/fwlink/p/?LinkId=2124703", .headers = {}, .most = 20 << 20, .patience = 120s, .bring = {}});
    if (!got) return std::unexpected(got.error());
    if (got->status != 200 || !got->body.starts_with("MZ")) return std::unexpected("that's no program");
    const auto file = win::temp_dir() / std::format(L"storm-webview2-{}.exe", win::wide(win::random_word()));
    if (!write_whole(file, got->body)) return std::unexpected("it can't be written");
    win::run(file, L"/silent /install");
    gone(file);
    return has_web_view() ? std::expected<void, std::string>() : std::unexpected("it's still missing");
}

// ─── Windows' list of apps, shortcuts ───

void list(const fs::path& dir, const std::string& version, size_t size) {
    const std::wstring exe = dir / PROGRAM;
    registry::set(OURS, L"InstallLocation", dir);
    // The words electron-builder's installer looks for, should somebody go back to an old version with it.
    registry::set(OURS, L"KeepShortcuts", L"true");
    registry::set(OURS, L"ShortcutName", L"Storm Central");
    const std::pair<const wchar_t*, std::wstring> texts[] = {
        {L"DisplayName", L"Storm Central"}, {L"DisplayVersion", win::wide(version)}, {L"DisplayIcon", exe + L",0"}, {L"Publisher", L"KingCreeper531"},
        {L"URLInfoAbout", L"https://www.stormcentralwx.com"}, {L"InstallLocation", dir}, {L"UninstallString", L'"' + exe + L"\" --uninstall"}, {L"QuietUninstallString", L'"' + exe + L"\" --uninstall /S"},
    };
    for (const auto& [name, text] : texts) registry::set(LISTED, name, text);
    registry::set(LISTED, L"NoModify", 1);
    registry::set(LISTED, L"NoRepair", 1);
    registry::set(LISTED, L"EstimatedSize", static_cast<DWORD>(size / 1024));
}

std::vector<fs::path> links() {
    std::vector<fs::path> all;
    for (const auto* id : {&FOLDERID_Programs, &FOLDERID_Desktop})
        if (const auto d = folder(*id)) all.push_back(*d / LINK);
    return all;
}

HRESULT link(const fs::path& at, const fs::path& exe) {
    ComPtr<IShellLinkW> l;
    ComPtr<IPropertyStore> about;
    ComPtr<IPersistFile> file;
    PROPVARIANT id;
    HRESULT is = CoCreateInstance(CLSID_ShellLink, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&l));
    if (SUCCEEDED(is)) is = l->SetPath(exe.c_str());
    if (SUCCEEDED(is)) is = l->SetIconLocation(exe.c_str(), 0);
    if (SUCCEEDED(is)) is = l->SetDescription(L"Weather, NEXRAD radar and warnings");
    if (SUCCEEDED(is)) is = l->SetWorkingDirectory(exe.parent_path().c_str());
    if (SUCCEEDED(is)) is = l.As(&about);
    if (SUCCEEDED(is)) is = InitPropVariantFromString(APP_ID, &id);
    if (SUCCEEDED(is)) {
        is = about->SetValue(PKEY_AppUserModel_ID, id);
        PropVariantClear(&id);
    }
    if (SUCCEEDED(is)) is = about->Commit();
    if (SUCCEEDED(is)) is = l.As(&file);
    return SUCCEEDED(is) ? file->Save(at.c_str(), TRUE) : is;
}

/// The version before goes after a day of the new one, and the Electron app's downloads with it.
void tidy() {
    if (registry::number(OURS, L"Good").value_or(MAXDWORD) + uint64_t{86'400} > now()) return;
    std::thread([] { gone(folders().previous), gone(win::local_dir() / L"stormcentral-desktop-updater"); }).detach();
}
}

fs::path place() {
    if (const auto known = registry::text(OURS, L"InstallLocation"); known && !known->empty()) return *known;
    if (const auto programs = folder(FOLDERID_UserProgramFiles)) return *programs / L"stormcentral-desktop";
    return win::local_dir() / L"Programs" / L"stormcentral-desktop";
}
bool is_installed() { return same(win::program().parent_path(), place()); }

void wait_until_ended(std::chrono::seconds patience) { (void)ends_within(place(), patience); }

std::wstring mend_line(const Folders& f) {
    return std::format(LR"(/d /c if not exist "{0}\{3}" (if exist "{1}\{3}" (move "{1}" "{0}") else (move "{2}" "{0}")))", f.dir.wstring(), f.fresh.wstring(), f.previous.wstring(), PROGRAM);
}

std::expected<void, Trouble> install(std::string_view program, std::string_view icon, const std::string& version, const Log& log) {
    const Folders f = folders();
    const auto wrong = [](Trouble::What what, std::string why = {}) { return std::unexpected(Trouble{what, std::move(why)}); };
    const bool old = is_electron(f.dir);
    log.say(std::format("setup: {} into {} ({})", version, to_utf8(f.dir), old ? "over the Electron app" : is_there(f.dir / PROGRAM) ? "over an older version" : "new here"));
    // First of all, whatever comes: the places and settings of the app that's there.
    if (old) log.say(moving::OldApp{win::roaming_dir() / L"StormCentral"}.keep_copy() ? "setup: a copy of the places and settings is kept" : "setup: no copy of the places and settings: there are none, or they can't be read");
    if (!has_web_view()) {
        log.say("setup: WebView2 is missing, getting it from Microsoft");
        if (const auto got = get_web_view(); !got) return wrong(Trouble::NoWebView, got.error());
    }
    // A cut in an earlier try.
    if (is_there(f.previous) || is_there(f.fresh)) {
        const auto mended = f.mend();
        if (!mended) log.say("setup: " + mended.error());
        else if (*mended) log.say("setup: put a version back in its place first");
    }
    gone(f.fresh);
    const auto began = Clock::now();
    const auto after = [&](std::string_view what) { log.say(std::format("setup: {} after {:.1f} s", what, std::chrono::duration<double>(Clock::now() - began).count())); };
    if (!write_whole(f.fresh / PROGRAM, program)) return wrong(Trouble::Folder, "the new version can't be written");
    // It has to start here and show a page before anything is taken away.
    if (win::run(f.fresh / PROGRAM, L"--self-test", win::Show::No) != 0u) {
        gone(f.fresh);
        return wrong(Trouble::DoesntStart);
    }
    after("it starts here,");
    if (old) {
        // Its updater has it quitting already.
        if (!ends_within(f.dir, 4s)) {
            log.say("setup: the Electron app still runs, asking it to quit");
            ask_to_quit(f.dir);
        }
    } else if (is_there(f.dir / PROGRAM) && !running(f.dir).empty()) {
        // One of ours quits when it's told to.
        win::run(f.dir / PROGRAM, L"--quit");
    }
    stop(f.dir, 15s);
    after("the version before has ended,");
    registry::set(RUN_ONCE, L"StormCentral", L"cmd.exe " + mend_line(f));
    const auto swapped = f.swap(40);
    registry::remove(RUN_ONCE, L"StormCentral");
    if (!swapped) {
        gone(f.fresh);
        return wrong(Trouble::Folder, swapped.error());
    }
    const auto shortcuts = links();
    const bool fresh = !is_there(f.previous) && !std::ranges::any_of(shortcuts, is_there);
    list(f.dir, version, program.size());
    if (fresh)
        for (const auto& l : shortcuts)
            if (const HRESULT is = link(l, f.dir / PROGRAM); FAILED(is)) log.say(std::format("setup: {}: {:#x}", to_utf8(l), static_cast<unsigned long>(is)));
    introduce(icon);
    registry::set(OURS, L"Starts", DWORD{0});
    registry::remove(OURS, L"Good");
    SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, nullptr, nullptr);
    log.say("setup: " + version + " is in place");
    return {};
}

void introduce(std::string_view icon) {
    // A picture file is all that notifications take.
    const auto picture = win::local_dir() / L"StormCentral" / L"icon.png";
    registry::set(NAMED, L"DisplayName", L"Storm Central");
    if (is_there(picture) || write_whole(picture, icon)) registry::set(NAMED, L"IconUri", picture);
    const auto exe = place() / PROGRAM;
    if (!is_there(exe)) return;
    registry::set(LINKS, L"", L"URL:stormcentral");
    registry::set(LINKS, L"URL Protocol", L"");
    registry::set(std::wstring(LINKS) + L"\\shell\\open\\command", L"", L'"' + exe.wstring() + L"\" \"%1\"");
}

bool started(const Log& log) {
    if (!is_installed()) return false;
    if (registry::number(OURS, L"Good")) return tidy(), false;
    const Folders f = folders();
    const DWORD n = registry::number(OURS, L"Starts").value_or(0) + 1;
    registry::set(OURS, L"Starts", n);
    if (n <= 3 || !is_there(f.previous / PROGRAM)) return false;
    log.say("this version ended three times before it showed anything: going back to the one before");
    const auto copy = win::temp_dir() / L"storm-central-back.exe";
    std::error_code e;
    fs::copy_file(win::program(), copy, fs::copy_options::overwrite_existing, e);
    return !e && win::start(copy, L"--back " + win::quoted(f.dir), win::Show::No);
}

void back(const fs::path& dir) {
    if (!same(dir, place())) return;
    stop(dir, 10s);
    const bool is = Folders::beside(dir, PROGRAM).back(40).has_value();
    registry::set(OURS, L"Good", static_cast<DWORD>(now()));
    if (is) win::start(dir / PROGRAM);
}

void is_good() {
    if (!is_installed()) return;
    if (!registry::number(OURS, L"Good")) registry::set(OURS, L"Good", static_cast<DWORD>(now()));
    tidy();
}

void uninstall(bool quiet) {
    if (!is_installed()) return;
    if (!quiet) {
        const wchar_t* text = pages::is_spanish(win::language()) ? L"¿Quieres quitar Storm Central de este PC?\n\nTus lugares y ajustes se conservan por si vuelves a instalarlo." : L"Do you want to remove Storm Central from this PC?\n\nYour places and settings stay, in case you install it again.";
        if (MessageBoxW(nullptr, text, L"Storm Central", MB_OKCANCEL | MB_ICONQUESTION) != IDOK) return;
    }
    const Folders f = folders();
    const std::wstring exe = f.dir / PROGRAM;
    win::run(exe, L"--quit");
    stop(f.dir, 10s);
    for (const auto& l : links()) gone(l);
    for (const auto& [name, text] : registry::texts(RUN))
        if (begins(text, exe) || begins(text, L'"' + exe)) registry::remove(RUN, name);
    for (const auto& key : {OURS, LISTED, NAMED, std::wstring(LINKS)}) registry::remove_all(key);
    const auto local = win::local_dir();
    for (const auto& d : {f.previous, local / L"stormcentral-desktop-updater", local / L"StormCentral" / L"Update", local / L"StormCentral" / L"Outside"}) gone(d);
    // The program itself, once it has ended. Something that looks into new files, as virus scanners do, can hold it a while.
    win::start(cmd(), std::format(LR"(/d /c for /l %i in (1,1,60) do if exist "{0}" (ping -n 2 127.0.0.1 > nul & rmdir /s /q "{0}"))", f.dir.wstring()), win::Show::No, win::temp_dir());
}
}
