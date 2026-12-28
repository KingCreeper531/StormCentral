// The little of Windows that the app and its installer both need, with everything that has to be given back giving itself back.
#pragma once
#include "files.h"
#include <chrono>
#include <memory>
#include <span>
#include <string>
#include <string_view>
#include <vector>
#include <windows.h>

namespace storm::win {
/// Between the app's UTF-8 and Windows' UTF-16.
std::wstring wide(std::string_view text);
std::string narrow(std::wstring_view text);

struct CloseIt { void operator()(HANDLE h) const { CloseHandle(h); } };
using Handle = std::unique_ptr<void, CloseIt>;
/// CreateFile and its like say "none" in two ways.
inline Handle handle(HANDLE h) { return Handle(h == INVALID_HANDLE_VALUE ? nullptr : h); }

struct FreeIt { void operator()(void* p) const; };
/// Text that Windows or WebView2 made for whoever asked: `get` is called with where it goes.
template <class Get> std::string text_from(Get get) {
    wchar_t* made = nullptr;
    const HRESULT is = get(&made);
    const std::unique_ptr<wchar_t, FreeIt> text(made);
    return SUCCEEDED(is) && text ? narrow(text.get()) : std::string();
}

/// What was compiled into the program (its .rc file).
std::string_view resource(int id);

std::optional<std::wstring> environment(const wchar_t* name);
/// %LOCALAPPDATA% and %APPDATA%.
fs::path local_dir();
fs::path roaming_dir();
fs::path temp_dir();
/// This program's own file.
fs::path program();
/// The words after its name.
std::vector<std::string> arguments();
bool has(const std::vector<std::string>& args, std::string_view word);
/// The person's first language, as "es-MX".
std::string language();

/// 16 bytes nobody can guess, as letters.
std::string random_word();

enum class Show { Yes, No };
/// Starts a program. `line` is what comes after its name, spelled as Windows wants it (`quoted`).
Handle start(const fs::path& program, const std::wstring& line = {}, Show show = Show::Yes, const fs::path& in = {});
/// The same, and waits for its end. None when it didn't start.
std::optional<DWORD> run(const fs::path& program, const std::wstring& line = {}, Show show = Show::Yes);
std::wstring quoted(const fs::path& path);
}
