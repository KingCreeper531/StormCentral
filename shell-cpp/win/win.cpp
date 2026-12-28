#include "win.h"
#include <bcrypt.h>
#include <format>
#include <vector>
#include <objbase.h>
#include <shellapi.h>

namespace storm::win {
std::wstring wide(std::string_view s) {
    const int n = static_cast<int>(s.size());
    std::wstring out(static_cast<size_t>(MultiByteToWideChar(CP_UTF8, 0, s.data(), n, nullptr, 0)), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.data(), n, out.data(), static_cast<int>(out.size()));
    return out;
}
std::string narrow(std::wstring_view s) {
    const int n = static_cast<int>(s.size());
    std::string out(static_cast<size_t>(WideCharToMultiByte(CP_UTF8, 0, s.data(), n, nullptr, 0, nullptr, nullptr)), '\0');
    WideCharToMultiByte(CP_UTF8, 0, s.data(), n, out.data(), static_cast<int>(out.size()), nullptr, nullptr);
    return out;
}

void FreeIt::operator()(void* p) const { CoTaskMemFree(p); }

std::string_view resource(int id) {
    const HRSRC at = FindResourceW(nullptr, MAKEINTRESOURCEW(id), RT_RCDATA);
    const HGLOBAL all = at ? LoadResource(nullptr, at) : nullptr;
    const auto* bytes = all ? static_cast<const char*>(LockResource(all)) : nullptr;
    return bytes ? std::string_view(bytes, SizeofResource(nullptr, at)) : std::string_view();
}

std::optional<std::wstring> environment(const wchar_t* name) {
    std::wstring value(32'768, L'\0');
    const DWORD n = GetEnvironmentVariableW(name, value.data(), static_cast<DWORD>(value.size()));
    if (!n || n >= value.size()) return {};
    value.resize(n);
    return value;
}
fs::path temp_dir() {
    std::error_code e;
    return fs::temp_directory_path(e);
}
fs::path local_dir() { return environment(L"LOCALAPPDATA").value_or(temp_dir()); }
fs::path roaming_dir() { return environment(L"APPDATA").value_or(temp_dir()); }

fs::path program() {
    std::wstring at(32'768, L'\0');
    at.resize(GetModuleFileNameW(nullptr, at.data(), static_cast<DWORD>(at.size())));
    return at;
}
std::vector<std::string> arguments() {
    int n = 0;
    const auto free = [](LPWSTR* p) { LocalFree(p); };
    const std::unique_ptr<LPWSTR, decltype(free)> all(CommandLineToArgvW(GetCommandLineW(), &n), free);
    std::vector<std::string> args;
    if (all)
        for (const auto* a : std::span(all.get(), static_cast<size_t>(n)).subspan(1)) args.push_back(narrow(a));
    return args;
}
bool has(const std::vector<std::string>& args, std::string_view word) {
    for (const auto& a : args)
        if (_stricmp(a.c_str(), std::string(word).c_str()) == 0) return true;
    return false;
}

std::string language() {
    ULONG count = 0, size = 0;
    if (!GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &count, nullptr, &size) || !size) return {};
    std::wstring all(size, L'\0');
    if (!GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &count, all.data(), &size)) return {};
    return narrow(all.substr(0, all.find(L'\0')));
}

std::string random_word() {
    unsigned char bytes[16];
    if (BCryptGenRandom(nullptr, bytes, sizeof bytes, BCRYPT_USE_SYSTEM_PREFERRED_RNG) != 0) std::abort();
    std::string word;
    for (const auto b : bytes) word += std::format("{:02x}", b);
    return word;
}

Handle start(const fs::path& program, const std::wstring& line, Show show, const fs::path& in) {
    std::wstring all = quoted(program) + (line.empty() ? L"" : L" ") + line;
    STARTUPINFOW how{};
    how.cb = sizeof how;
    PROCESS_INFORMATION is{};
    if (!CreateProcessW(program.c_str(), all.data(), nullptr, nullptr, FALSE, show == Show::No ? CREATE_NO_WINDOW : 0, nullptr, in.empty() ? nullptr : in.c_str(), &how, &is)) return {};
    const Handle thread(is.hThread);
    return Handle(is.hProcess);
}
std::optional<DWORD> run(const fs::path& program, const std::wstring& line, Show show) {
    const Handle p = start(program, line, show);
    DWORD code = 0;
    if (!p || WaitForSingleObject(p.get(), INFINITE) != WAIT_OBJECT_0 || !GetExitCodeProcess(p.get(), &code)) return {};
    return code;
}
/// A path has no quotes in it. One that ends with a backslash needs that twice.
std::wstring quoted(const fs::path& path) {
    std::wstring p = path.wstring();
    if (p.ends_with(L'\\')) p += L'\\';
    return L'"' + p + L'"';
}
}
