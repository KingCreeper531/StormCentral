// JSON from outside. Parsing never throws: text that isn't JSON becomes a value that is no object, no text, nothing.
#pragma once
#include <nlohmann/json.hpp>
#include <optional>
#include <string>
#include <string_view>

namespace storm {
using Json = nlohmann::json;

inline Json parse(std::string_view text) { return Json::parse(text, nullptr, false); }
/// As text; what isn't UTF-8 in it becomes U+FFFD.
inline std::string say(const Json& v) { return v.dump(-1, ' ', false, Json::error_handler_t::replace); }

/// One field, or null. A reference: a value from outside can be nested so deeply that copying it would use up the stack.
inline const Json& field(const Json& v, const char* key) {
    static const Json none;
    if (!v.is_object()) return none;
    const auto it = v.find(key);
    return it == v.end() ? none : *it;
}
inline const std::string* text_of(const Json& v) { return v.get_ptr<const std::string*>(); }
inline std::string text_or(const Json& v, const char* otherwise = "") {
    const auto* s = text_of(v);
    return s ? *s : otherwise;
}
inline std::optional<bool> bool_of(const Json& v) { return v.is_boolean() ? std::optional(v.get<bool>()) : std::nullopt; }
inline bool is_true(const Json& v) { return bool_of(v).value_or(false); }
inline std::optional<uint64_t> number_of(const Json& v) { return v.is_number_unsigned() ? std::optional(v.get<uint64_t>()) : std::nullopt; }
}
