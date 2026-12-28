#pragma once
#include <string>
#include <string_view>

namespace storm::win {
/// 64 bytes, made by Windows; nothing when it couldn't.
std::string sha512(std::string_view bytes);
}
