// The person's own part of the registry (HKEY_CURRENT_USER). Whatever goes wrong there is no reason to stop.
#pragma once
#include <optional>
#include <string>
#include <vector>
#include <windows.h>

namespace storm::registry {
struct Named {
    std::wstring name, text;
};
std::optional<std::wstring> text(const std::wstring& key, const wchar_t* name, HKEY from = HKEY_CURRENT_USER);
std::optional<DWORD> number(const std::wstring& key, const wchar_t* name);
/// The first byte of a value of bytes.
std::optional<BYTE> first_byte(const std::wstring& key, const std::wstring& name);
/// All texts of a key.
std::vector<Named> texts(const std::wstring& key);

/// These make the key when it isn't there. False: not written.
bool set(const std::wstring& key, const wchar_t* name, const std::wstring& text);
bool set(const std::wstring& key, const wchar_t* name, DWORD number);
bool set_bytes(const std::wstring& key, const std::wstring& name, const void* bytes, DWORD size);
void remove(const std::wstring& key, const std::wstring& name);
/// The key with all that's in it.
void remove_all(const std::wstring& key);
}
