#include "login.h"
#include "install.h"
#include "registry.h"
#include "win.h"
#include <appmodel.h>

namespace storm::login {
namespace {
constexpr const wchar_t* RUN = L"Software\\Microsoft\\Windows\\CurrentVersion\\Run";
/// Where Task Manager keeps what somebody switched off.
constexpr const wchar_t* SWITCHED = L"Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run";

/// The names of the entries that start this program: the Electron app gave its own.
std::vector<std::wstring> entries() {
    const std::wstring me = win::program();
    std::vector<std::wstring> names;
    for (const auto& [name, text] : registry::texts(RUN)) {
        const std::wstring_view line = std::wstring_view(text).substr(text.starts_with(L'"') ? 1 : 0);
        if (line.size() >= me.size() && CompareStringOrdinal(line.data(), static_cast<int>(me.size()), me.c_str(), static_cast<int>(me.size()), TRUE) == CSTR_EQUAL) names.push_back(name);
    }
    return names;
}
}

bool from_store() {
    UINT32 n = 0;
    return GetCurrentPackageFullName(&n, nullptr) != APPMODEL_ERROR_NO_PACKAGE;
}
bool is_supported() { return !from_store() && install::is_installed(); }

bool is_on() {
    for (const auto& name : entries())
        if (!(registry::first_byte(SWITCHED, name).value_or(0) & 1)) return true;
    return false;
}

bool set(bool on) {
    auto names = entries();
    if (on && names.empty()) names.emplace_back(install::APP_ID);
    bool all = true;
    for (const auto& name : names) {
        if (on) all &= registry::set(RUN, name.c_str(), win::quoted(win::program()) + L" --hidden");
        else registry::remove(RUN, name);
        // Switched on here counts more than switched off in Task Manager before.
        constexpr BYTE yes[12] = {2};
        if (on) registry::set_bytes(SWITCHED, name, yes, sizeof yes);
        else registry::remove(SWITCHED, name);
    }
    return all;
}
}
