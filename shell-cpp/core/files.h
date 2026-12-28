// Small files of the app's own: written whole or not at all, and a log that doesn't grow for good.
#pragma once
#include <filesystem>
#include <optional>
#include <string>
#include <string_view>

namespace storm {
namespace fs = std::filesystem;

std::string to_utf8(const fs::path& path);
fs::path from_utf8(std::string_view text);

std::optional<std::string> read_file(const fs::path& file);
/// Writes beside the file and puts it in place, so that a power cut never leaves half of one.
bool write_whole(const fs::path& file, std::string_view text);

/// Appends to a file, which starts anew when it passes 1 MB. Never fails: a full disk is no reason to stop watching for
/// warnings. Any thread may say something.
class Log {
public:
    explicit Log(fs::path file);
    void say(std::string_view line) const;

private:
    fs::path file_;
};

/// Seconds, and milliseconds, since 1970.
uint64_t now();
uint64_t now_ms();
/// 2026-12-28T18:17:19.930Z, as the old app's log has it.
std::string iso(uint64_t ms);
}
