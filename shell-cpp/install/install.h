// Storm Central on a Windows PC: for one person, without an administrator, where the Electron app's installer put it
// (%LOCALAPPDATA%\Programs\stormcentral-desktop) and under the same name in the registry. Shortcuts, the login entry and
// stormcentral:// links all lead to that folder's StormCentral.exe, so they go on working when the folder is swapped.
#pragma once
#include "swap.h"
#include <chrono>

namespace storm::install {
inline constexpr const wchar_t* PROGRAM = L"StormCentral.exe";
/// Shortcuts, notifications and the taskbar know the app by it, as the Electron app's did.
inline constexpr const wchar_t* APP_ID = L"io.github.kingcreeper531.stormcentral";
/// What electron-builder makes of the app's id: one product in Windows' list of apps, before and after.
inline constexpr const wchar_t* PRODUCT = L"67d129fe-a9d9-5861-a0ca-0ed6824af137";

/// Where it is, or would go.
fs::path place();
/// This program is the installed one, not a copy that somebody runs from a folder.
bool is_installed();

struct Trouble {
    enum What { NoWebView, DoesntStart, Folder } what;
    std::string why;
};
/// `program` is the app's whole file, `icon` the picture for its notifications. Until the swap nothing of what's there
/// changes: when something goes wrong before, or in it, the old app is where it was, and starts.
std::expected<void, Trouble> install(std::string_view program, std::string_view icon, const std::string& version, const Log& log);
/// Before an app is started again: until every process of the one before has ended, or a browser that begins finds its storage
/// still held by the other. Nobody is ended for it.
void wait_until_ended(std::chrono::seconds patience);
/// What Windows runs at the next sign-in, should the power go between the swap's two renames: `Folders::mend`, without any
/// program of ours to count on. For cmd.exe.
std::wstring mend_line(const Folders& f);

/// The app's name for notifications, and stormcentral:// links. The installed app says it again at every start.
void introduce(std::string_view icon);
/// At each start of the installed app. A new version that ended three times before it showed anything goes, and the one
/// before comes back: true when this program is to end for that.
bool started(const Log& log);
/// The app has shown its page: this version stays.
void is_good();
/// In a copy of the program, since a folder can't be moved while a program in it runs (`--back <folder>`).
void back(const fs::path& dir);
/// Takes the app off. Places, settings and the sign-in stay for the next time, as before.
void uninstall(bool quiet);
}
