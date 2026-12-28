#include "address.h"
#include "utf8.h"
#include <ada.h>
#include <algorithm>
#include <array>
#include <charconv>

namespace storm::address {
namespace {
using Url = ada::url_aggregator;

std::optional<Url> read(std::string_view address) {
    auto u = ada::parse<Url>(address);
    return u ? std::optional(std::move(*u)) : std::nullopt;
}
std::string text(const Url& u) { return std::string(u.get_href()); }
bool has_name(const Url& u) { return !u.get_username().empty() || !u.get_password().empty(); }

/// Numbers with `between` between them. The addresses come out of the parser above in one way of writing only.
template <size_t N> size_t numbers(std::string_view s, char between, int base, std::array<unsigned, N>& to) {
    size_t n = 0;
    while (n < N && !s.empty()) {
        const auto [end, wrong] = std::from_chars(s.data(), s.data() + s.size(), to[n], base);
        if (wrong != std::errc()) break;
        n++;
        s.remove_prefix(static_cast<size_t>(end - s.data()));
        if (!s.starts_with(between)) break;
        s.remove_prefix(1);
    }
    return n;
}

bool is_nearby_ipv4(std::string_view host) {
    std::array<unsigned, 4> ip{};
    if (numbers(host, '.', 10, ip) != 4) return true;
    const auto [a, b, c, d] = ip;
    return a == 0 || a == 10 || a == 127 || (a == 169 && b == 254) || (a == 172 && b >= 16 && b <= 31) || (a == 192 && b == 168) || (a == 100 && b >= 64 && b <= 127) || a >= 224;
}

bool is_nearby_ipv6(std::string_view host) {
    if (host.size() < 4 || !host.starts_with('[') || !host.ends_with(']')) return true;
    host = host.substr(1, host.size() - 2);
    std::array<unsigned, 8> ip{}, end{};
    const auto gap = host.find("::");
    const size_t before = numbers(host.substr(0, gap), ':', 16, ip);
    if (gap != host.npos) {
        const size_t after = numbers(host.substr(gap + 2), ':', 16, end);
        if (before + after > 7) return true;
        std::copy_n(end.begin(), after, ip.end() - static_cast<ptrdiff_t>(after));
    } else if (before != 8) {
        return true;
    }
    const bool starts_empty = std::all_of(ip.begin(), ip.begin() + 5, [](unsigned n) { return n == 0; });
    const bool this_computer = starts_empty && ip[5] == 0 && ip[6] == 0 && ip[7] <= 1;
    return this_computer || (starts_empty && ip[5] == 0xffff) || (ip[0] & 0xfe00) == 0xfc00 || (ip[0] & 0xffc0) == 0xfe80;
}

/// This computer and the networks around it. The app's own server can answer there.
bool is_nearby(const Url& u) {
    std::string_view host = u.get_hostname();
    if (host.empty()) return true;
    if (u.host_type == ada::url_host_type::IPV4) return is_nearby_ipv4(host);
    if (u.host_type == ada::url_host_type::IPV6) return is_nearby_ipv6(host);
    if (host.ends_with('.')) host.remove_suffix(1);
    constexpr std::string_view ends[] = {".localhost", ".local", ".internal", ".home.arpa", ".lan", ".home"};
    return host.find('.') == host.npos || std::ranges::any_of(ends, [&](std::string_view e) { return host.ends_with(e); });
}

bool is_color(std::string_view c) {
    return c.size() == 7 && c[0] == '#' && c.find_first_not_of("0123456789abcdefABCDEF", 1) == c.npos;
}
}

std::optional<std::string> origin(std::string_view address) {
    const auto u = read(address);
    if (!u) return {};
    std::string o = u->get_origin();
    return o == "null" ? std::nullopt : std::optional(std::move(o));
}

std::optional<Home> Home::of(std::string_view url, std::string_view backup) {
    const auto u = read(url);
    auto main = address::origin(url);
    if (!u || !main) return {};
    Home h;
    h.url_ = text(*u);
    h.origins_.push_back(std::move(*main));
    if (auto b = address::origin(backup)) h.origins_.push_back(std::move(*b));
    return h;
}
bool Home::has(std::string_view address) const {
    const auto o = address::origin(address);
    return o && std::ranges::find(origins_, *o) != origins_.end();
}
bool Home::is_main(std::string_view address) const { return address::origin(address) == origins_.front(); }

std::optional<std::string> for_browser(std::string_view address) {
    const auto u = read(address);
    if (!u) return {};
    const auto p = u->get_protocol();
    return p == "https:" || p == "http:" || p == "mailto:" ? std::optional(text(*u)) : std::nullopt;
}

std::optional<std::string> https(std::string_view address) {
    const auto u = read(address);
    return u && u->get_protocol() == "https:" && !has_name(*u) ? std::optional(text(*u)) : std::nullopt;
}

std::optional<std::string> outside(std::string_view address) {
    if (address.size() > 4000) return {};
    auto u = read(address);
    if (!u) return {};
    // Sites answer https at the address they gave without it.
    if (u->get_protocol() == "http:" && u->get_port().empty() && !u->set_protocol("https:")) return {};
    return u->get_protocol() == "https:" && !has_name(*u) && !is_nearby(*u) ? std::optional(text(*u)) : std::nullopt;
}

bool outside_may_load(std::string_view address) {
    const auto u = read(address);
    if (!u) return false;
    const auto p = u->get_protocol();
    return p == "data:" || p == "blob:" || ((p == "https:" || p == "wss:") && !is_nearby(*u));
}

std::optional<Parts> parts(std::string_view address) {
    const auto u = read(address);
    if (!u || u->get_host().empty()) return {};
    std::string rest = std::string(u->get_pathname()) + std::string(u->get_search());
    return Parts{std::string(u->get_host()), rest == "/" ? "" : std::move(rest)};
}

std::optional<OutsideRequest> outside_request(const Json& v) {
    const auto* url = text_of(field(v, "url"));
    if (!url) return {};
    auto to = outside(*url);
    if (!to) return {};
    OutsideRequest r{std::move(*to), {}, text_or(field(v, "lang")) == "es"};
    if (const auto* bar = text_of(field(v, "bar")); bar && is_color(*bar)) r.bar = *bar;
    return r;
}

std::optional<std::string> popout_key(const Home& home, std::string_view address) {
    const auto u = home.has(address) ? read(address) : std::nullopt;
    if (!u) return {};
    ada::url_search_params ask(u->get_search());
    if (u->get_pathname() == "/broadcast" && ask.has("desk")) return "picture";
    const auto view = ask.get("view");
    if (u->get_pathname() != "/pro-window" || !view) return {};
    const bool pane = view->size() == 2 && (*view)[0] == 'p' && (*view)[1] >= '1' && (*view)[1] <= '9';
    return pane || *view == "panel" ? std::optional(std::string(*view)) : std::nullopt;
}
}
