#include "utf8.h"

namespace storm::utf8 {
char32_t next(std::string_view& s) {
    constexpr char32_t bad = 0xfffd;
    const auto first = static_cast<unsigned char>(s.front());
    s.remove_prefix(1);
    if (first < 0x80) return first;
    const size_t more = first >= 0xf0 ? 3 : first >= 0xe0 ? 2 : 1;
    if (first < 0xc2 || first > 0xf4 || s.size() < more) return bad;
    char32_t c = first & (0x3f >> more);
    for (size_t i = 0; i < more; i++) {
        const auto b = static_cast<unsigned char>(s[i]);
        if ((b & 0xc0) != 0x80) return bad;
        c = c << 6 | (b & 0x3f);
    }
    if (c > 0x10ffff || (c >= 0xd800 && c < 0xe000) || (more == 2 && c < 0x800) || (more == 3 && c < 0x10000)) return bad;
    s.remove_prefix(more);
    return c;
}

void add(std::string& to, char32_t c) {
    const auto put = [&](char32_t b) { to.push_back(static_cast<char>(b)); };
    if (c < 0x80) return put(c);
    if (c < 0x800) return put(0xc0 | c >> 6), put(0x80 | (c & 0x3f));
    if (c < 0x10000) return put(0xe0 | c >> 12), put(0x80 | (c >> 6 & 0x3f)), put(0x80 | (c & 0x3f));
    put(0xf0 | c >> 18), put(0x80 | (c >> 12 & 0x3f)), put(0x80 | (c >> 6 & 0x3f)), put(0x80 | (c & 0x3f));
}

std::string plain(std::string_view s, size_t most) {
    std::string out;
    for (size_t n = 0; !s.empty() && n < most;) {
        const char32_t c = next(s);
        if (c != '\n' && (c < 0x20 || (c >= 0x7f && c < 0xa0))) continue;
        add(out, c);
        n++;
    }
    return out;
}

size_t units(std::string_view s) {
    size_t n = 0;
    while (!s.empty()) n += next(s) > 0xffff ? 2 : 1;
    return n;
}

std::string cut(std::string_view s, size_t most) {
    std::string out;
    for (size_t n = 0; !s.empty();) {
        const char32_t c = next(s);
        n += c > 0xffff ? 2 : 1;
        if (n > most) break;
        add(out, c);
    }
    return out;
}

std::string from_utf16le(std::string_view b) {
    std::string out;
    const auto unit = [&](size_t i) { return static_cast<char32_t>(static_cast<unsigned char>(b[i]) | static_cast<unsigned char>(b[i + 1]) << 8); };
    for (size_t i = 0; i + 1 < b.size(); i += 2) {
        char32_t c = unit(i);
        if (c >= 0xd800 && c < 0xe000) {
            const char32_t low = c < 0xdc00 && i + 3 < b.size() ? unit(i + 2) : 0;
            if (low >= 0xdc00 && low < 0xe000) {
                c = 0x10000 + ((c - 0xd800) << 10) + (low - 0xdc00);
                i += 2;
            } else {
                c = 0xfffd;
            }
        }
        add(out, c);
    }
    return out;
}

std::string from_latin1(std::string_view b) {
    std::string out;
    for (const char c : b) add(out, static_cast<unsigned char>(c));
    return out;
}

std::string_view trim(std::string_view s) {
    constexpr std::string_view space = " \t\r\n\f\v";
    const auto from = s.find_first_not_of(space);
    return from == s.npos ? std::string_view() : s.substr(from, s.find_last_not_of(space) - from + 1);
}

std::string lower(std::string_view s) {
    std::string out(s);
    for (char& c : out)
        if (c >= 'A' && c <= 'Z') c = static_cast<char>(c + 'a' - 'A');
    return out;
}
}
