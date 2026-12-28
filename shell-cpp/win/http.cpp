#include "http.h"
#include "win.h"
#include <algorithm>
#include <format>
#include <winhttp.h>

namespace storm::http {
namespace {
std::string trouble(const char* what) { return std::format("{}: Windows says {}", what, GetLastError()); }
/// A line break in one would start another header.
bool is_one_line(const std::string& s) { return s.find_first_of(std::string_view("\r\n\0", 3)) == s.npos; }
}

void Client::Close::operator()(void* h) const { WinHttpCloseHandle(h); }

Client::Client(const std::string& agent, bool https_only)
    : session_(WinHttpOpen(win::wide(agent).c_str(), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, WINHTTP_NO_PROXY_NAME, WINHTTP_NO_PROXY_BYPASS, 0)), https_only_(https_only) {}

std::expected<Response, std::string> Client::get(const Request& r) const {
    using Clock = std::chrono::steady_clock;
    const auto end = Clock::now() + r.patience;
    const std::wstring url = win::wide(r.url);
    URL_COMPONENTSW parts{};
    parts.dwStructSize = sizeof parts;
    // They point into `url`: nothing is copied.
    parts.dwHostNameLength = parts.dwUrlPathLength = parts.dwExtraInfoLength = static_cast<DWORD>(-1);
    if (!WinHttpCrackUrl(url.c_str(), static_cast<DWORD>(url.size()), 0, &parts)) return std::unexpected(trouble("address"));
    const bool secure = parts.nScheme == INTERNET_SCHEME_HTTPS;
    if (!secure && https_only_) return std::unexpected("not encrypted");
    const std::wstring host(parts.lpszHostName, parts.dwHostNameLength);
    std::wstring what(parts.lpszUrlPath, parts.dwUrlPathLength);
    what.append(parts.lpszExtraInfo, parts.dwExtraInfoLength);
    // What comes after # is for whoever asked.
    what.resize(std::min(what.find(L'#'), what.size()));

    const Handle server(session_ ? WinHttpConnect(session_.get(), host.c_str(), parts.nPort, 0) : nullptr);
    const Handle ask(server ? WinHttpOpenRequest(server.get(), L"GET", what.c_str(), nullptr, WINHTTP_NO_REFERER, WINHTTP_DEFAULT_ACCEPT_TYPES, secure ? WINHTTP_FLAG_SECURE : 0) : nullptr);
    if (!ask) return std::unexpected(trouble("start"));
    DWORD off = WINHTTP_DISABLE_COOKIES | WINHTTP_DISABLE_AUTHENTICATION | (r.headers.contains("Cookie") ? WINHTTP_DISABLE_REDIRECTS : 0);
    if (!WinHttpSetOption(ask.get(), WINHTTP_OPTION_DISABLE_FEATURE, &off, sizeof off)) return std::unexpected(trouble("options"));
    DWORD unpack = WINHTTP_DECOMPRESSION_FLAG_ALL;
    WinHttpSetOption(ask.get(), WINHTTP_OPTION_DECOMPRESSION, &unpack, sizeof unpack);
    const int wait = static_cast<int>(std::chrono::milliseconds(r.patience).count());
    WinHttpSetTimeouts(ask.get(), std::min(wait, 12'000), std::min(wait, 20'000), wait, wait);
    for (const auto& [name, value] : r.headers) {
        if (name.empty() || !is_one_line(name) || !is_one_line(value)) return std::unexpected("a header of several lines");
        const auto line = win::wide(name + ": " + value);
        if (!WinHttpAddRequestHeaders(ask.get(), line.c_str(), static_cast<DWORD>(line.size()), WINHTTP_ADDREQ_FLAG_ADD | WINHTTP_ADDREQ_FLAG_REPLACE)) return std::unexpected(trouble("headers"));
    }
    if (!WinHttpSendRequest(ask.get(), WINHTTP_NO_ADDITIONAL_HEADERS, 0, WINHTTP_NO_REQUEST_DATA, 0, 0, 0) || !WinHttpReceiveResponse(ask.get(), nullptr)) return std::unexpected(trouble("no answer"));

    Response got;
    DWORD status = 0, size = sizeof status;
    if (!WinHttpQueryHeaders(ask.get(), WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_HEADER_NAME_BY_INDEX, &status, &size, WINHTTP_NO_HEADER_INDEX)) return std::unexpected(trouble("status"));
    got.status = static_cast<int>(status);
    for (const char* name : r.bring) {
        std::wstring value(4096, L'\0');
        size = static_cast<DWORD>(value.size() * sizeof(wchar_t));
        if (WinHttpQueryHeaders(ask.get(), WINHTTP_QUERY_CUSTOM, win::wide(name).c_str(), value.data(), &size, WINHTTP_NO_HEADER_INDEX)) got.headers[name] = win::narrow(std::wstring_view(value).substr(0, size / sizeof(wchar_t)));
    }
    constexpr DWORD step = 64 * 1024;
    for (DWORD n = step; n;) {
        if (Clock::now() > end) return std::unexpected("it takes too long");
        const size_t have = got.body.size();
        got.body.resize(have + step);
        n = 0;
        if (!WinHttpReadData(ask.get(), got.body.data() + have, step, &n)) return std::unexpected(trouble("cut off"));
        got.body.resize(have + std::min(n, step));
        if (got.body.size() > r.most) return std::unexpected("too large");
    }
    return got;
}
}
