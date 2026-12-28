#pragma once
#include <optional>
#include <string>
#include <string_view>

namespace storm {
/// Strict: only its 64 letters, filled up with = to a multiple of four.
std::optional<std::string> from_base64(std::string_view text);
}
