// Text as the app has it everywhere: UTF-8. Windows' own UTF-16 only appears where Windows is called (win/text.h).
#pragma once
#include <cstdint>
#include <string>
#include <string_view>

namespace storm::utf8 {
/// Takes the next letter off the front; U+FFFD for bytes that are none.
char32_t next(std::string_view& text);
void add(std::string& to, char32_t c);
/// Without control characters but new lines, and at most so many letters.
std::string plain(std::string_view text, size_t most = SIZE_MAX);
/// How long it is in UTF-16.
size_t units(std::string_view text);
/// The first `most` units of UTF-16, never half a letter.
std::string cut(std::string_view text, size_t most);
std::string from_utf16le(std::string_view bytes);
std::string from_latin1(std::string_view bytes);

std::string_view trim(std::string_view text);
/// A to Z only.
std::string lower(std::string_view text);
}
