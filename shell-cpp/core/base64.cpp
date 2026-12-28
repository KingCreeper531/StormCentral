#include "base64.h"
#include <cstdint>

namespace storm {
std::optional<std::string> from_base64(std::string_view s) {
    constexpr std::string_view letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    if (s.size() % 4) return {};
    const size_t fill = s.ends_with("==") ? 2 : s.ends_with("=") ? 1 : 0;
    std::string out;
    out.reserve(s.size() / 4 * 3);
    uint32_t bits = 0;
    int have = 0;
    for (const char c : s.substr(0, s.size() - fill)) {
        const auto at = letters.find(c);
        if (at == letters.npos) return {};
        bits = (bits << 6 | static_cast<uint32_t>(at)) & 0xffffff;
        have += 6;
        if (have >= 8) out.push_back(static_cast<char>(bits >> (have -= 8) & 0xff));
    }
    // What's left over has to be nothing.
    if (bits & ((1u << have) - 1)) return {};
    return out;
}
}
