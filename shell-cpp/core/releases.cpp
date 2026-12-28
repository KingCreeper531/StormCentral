#include "releases.h"
#include "base64.h"
#include "utf8.h"
#include <algorithm>
#include <charconv>
#include <vector>

namespace storm::releases {
namespace {
bool is_digit(char c) { return c >= '0' && c <= '9'; }
bool is_letter(char c) { return is_digit(c) || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'); }
/// Letters and digits, and those of `also`.
bool only(std::string_view s, std::string_view also) {
    return std::ranges::all_of(s, [&](char c) { return is_letter(c) || also.find(c) != also.npos; });
}
std::string_view core(std::string_view v) { return v.substr(0, v.find_first_of("-+")); }

/// Takes the part up to `end` off the front.
std::string_view cut(std::string_view& s, char end) {
    const auto at = s.find(end);
    const auto part = s.substr(0, at);
    s = at == s.npos ? std::string_view() : s.substr(at + 1);
    return part;
}
std::optional<uint64_t> number(std::string_view s) {
    uint64_t n = 0;
    const auto [end, wrong] = std::from_chars(s.data(), s.data() + s.size(), n);
    return !s.empty() && wrong == std::errc() && end == s.data() + s.size() ? std::optional(n) : std::nullopt;
}

std::vector<uint64_t> parts(std::string_view v) {
    v = utf8::trim(v);
    if (v.starts_with('v') || v.starts_with('V')) v.remove_prefix(1);
    v = core(v);
    std::vector<uint64_t> all;
    while (!v.empty()) all.push_back(number(cut(v, '.')).value_or(0));
    // 1.2 is 1.2.0.
    while (!all.empty() && all.back() == 0) all.pop_back();
    return all;
}

bool is_version(std::string_view v) {
    if (v.size() >= 40 || !only(v, ".-+")) return false;
    std::string_view rest = core(v);
    if (rest.empty() || rest.ends_with('.')) return false;
    while (!rest.empty()) {
        const auto n = cut(rest, '.');
        if (n.empty() || !std::ranges::all_of(n, is_digit)) return false;
    }
    return true;
}

/// What a line of the feed says of `key`.
std::optional<std::string_view> value(std::string_view line, std::string_view key) {
    line = utf8::trim(line);
    while (line.starts_with("- ")) line.remove_prefix(2);
    if (!line.starts_with(key) || !line.substr(key.size()).starts_with(':')) return {};
    line = utf8::trim(line.substr(key.size() + 1));
    while (!line.empty() && (line.front() == '"' || line.front() == '\'')) line.remove_prefix(1);
    while (!line.empty() && (line.back() == '"' || line.back() == '\'')) line.remove_suffix(1);
    return line;
}
}

std::strong_ordering compare(std::string_view a, std::string_view b) { return parts(a) <=> parts(b); }

std::optional<Update> feed(std::string_view text, std::string_view ending) {
    std::optional<std::string_view> version, file, sum, size;
    bool past = false;
    while (!text.empty()) {
        const auto line = cut(text, '\n');
        if (!line.starts_with(' ')) {
            if (!version) version = value(line, "version");
        } else if (const auto name = value(line, "url")) {
            past = file.has_value();
            if (!past && name->ends_with(ending)) file = name;
        } else if (file && !past) {
            if (const auto s = value(line, "sha512")) sum = s;
            else if (const auto n = value(line, "size")) size = n;
        }
    }
    if (!version || !is_version(*version) || !file || !sum) return {};
    // A name, not a way to somewhere else.
    if (!only(*file, ".-_") || file->starts_with('.')) return {};
    auto bytes = from_base64(*sum);
    if (!bytes || bytes->size() != 64) return {};
    return Update{std::string(*version), std::string(*file), std::move(*bytes), size ? number(*size) : std::nullopt};
}

bool is_intact(std::string_view file, const Update& u, std::string (*sha512)(std::string_view)) {
    return u.size.value_or(file.size()) == file.size() && u.sha512.size() == 64 && sha512(file) == u.sha512;
}

bool is_repo(std::string_view repo) {
    const auto owner = cut(repo, '/');
    const auto ok = [](std::string_view s) { return !s.empty() && !s.starts_with('.') && only(s, "._-"); };
    return ok(owner) && ok(repo);
}
}
