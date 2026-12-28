#include "registry.h"
#include <memory>

namespace storm::registry {
namespace {
struct Close { void operator()(HKEY k) const { RegCloseKey(k); } };

/// A value's text. `size` counts bytes, and Windows sees to the zero at its end.
std::optional<std::wstring> read(HKEY from, const wchar_t* key, const wchar_t* name) {
    DWORD size = 0;
    if (RegGetValueW(from, key, name, RRF_RT_REG_SZ, nullptr, nullptr, &size) != ERROR_SUCCESS) return {};
    std::wstring value(size / sizeof(wchar_t) + 1, L'\0');
    size = static_cast<DWORD>(value.size() * sizeof(wchar_t));
    if (RegGetValueW(from, key, name, RRF_RT_REG_SZ, nullptr, value.data(), &size) != ERROR_SUCCESS) return {};
    value.resize(value.find(L'\0'));
    return value;
}
}

std::optional<std::wstring> text(const std::wstring& key, const wchar_t* name, HKEY from) { return read(from, key.c_str(), name); }

std::optional<DWORD> number(const std::wstring& key, const wchar_t* name) {
    DWORD n = 0, size = sizeof n;
    return RegGetValueW(HKEY_CURRENT_USER, key.c_str(), name, RRF_RT_REG_DWORD, nullptr, &n, &size) == ERROR_SUCCESS ? std::optional(n) : std::nullopt;
}

std::optional<BYTE> first_byte(const std::wstring& key, const std::wstring& name) {
    BYTE bytes[64]{};
    DWORD size = sizeof bytes;
    return RegGetValueW(HKEY_CURRENT_USER, key.c_str(), name.c_str(), RRF_RT_REG_BINARY, nullptr, bytes, &size) == ERROR_SUCCESS && size ? std::optional(bytes[0]) : std::nullopt;
}

std::vector<Named> texts(const std::wstring& key) {
    HKEY opened = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, key.c_str(), 0, KEY_READ, &opened) != ERROR_SUCCESS) return {};
    const std::unique_ptr<std::remove_pointer_t<HKEY>, Close> k(opened);
    std::vector<Named> all;
    // The longest name a value can have, and its zero.
    std::wstring name(16'384, L'\0');
    for (DWORD i = 0;; i++) {
        auto size = static_cast<DWORD>(name.size());
        if (RegEnumValueW(k.get(), i, name.data(), &size, nullptr, nullptr, nullptr, nullptr) != ERROR_SUCCESS) return all;
        const std::wstring n = name.substr(0, size);
        if (auto t = read(k.get(), nullptr, n.c_str())) all.push_back({n, std::move(*t)});
    }
}

bool set(const std::wstring& key, const wchar_t* name, const std::wstring& text) {
    return RegSetKeyValueW(HKEY_CURRENT_USER, key.c_str(), name, REG_SZ, text.c_str(), static_cast<DWORD>((text.size() + 1) * sizeof(wchar_t))) == ERROR_SUCCESS;
}
bool set(const std::wstring& key, const wchar_t* name, DWORD number) { return RegSetKeyValueW(HKEY_CURRENT_USER, key.c_str(), name, REG_DWORD, &number, sizeof number) == ERROR_SUCCESS; }
bool set_bytes(const std::wstring& key, const std::wstring& name, const void* bytes, DWORD size) { return RegSetKeyValueW(HKEY_CURRENT_USER, key.c_str(), name.c_str(), REG_BINARY, bytes, size) == ERROR_SUCCESS; }
void remove(const std::wstring& key, const std::wstring& name) { RegDeleteKeyValueW(HKEY_CURRENT_USER, key.c_str(), name.c_str()); }
void remove_all(const std::wstring& key) { RegDeleteTreeW(HKEY_CURRENT_USER, key.c_str()); }
}
