#include "files.h"
#include "utf8.h"
#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <format>
#include <fstream>
#include <memory>
#ifdef _WIN32
#include <io.h>
#else
#include <unistd.h>
#endif

namespace storm {
namespace {
struct Close {
    void operator()(std::FILE* f) const { std::fclose(f); }
};
using File = std::unique_ptr<std::FILE, Close>;

File create(const fs::path& file) {
#ifdef _WIN32
    std::FILE* f = nullptr;
    _wfopen_s(&f, file.c_str(), L"wb");
    return File(f);
#else
    return File(std::fopen(file.c_str(), "wb"));
#endif
}
bool on_the_disk(std::FILE* f) {
#ifdef _WIN32
    return std::fflush(f) == 0 && _commit(_fileno(f)) == 0;
#else
    return std::fflush(f) == 0 && fsync(fileno(f)) == 0;
#endif
}
}

std::string to_utf8(const fs::path& path) {
#ifdef _WIN32
    // Windows allows names that are no text; the library would throw at them.
    const auto& s = path.native();
    return utf8::from_utf16le({reinterpret_cast<const char*>(s.data()), s.size() * sizeof(wchar_t)});
#else
    return path.native();
#endif
}
fs::path from_utf8(std::string_view s) { return fs::path(std::u8string(s.begin(), s.end())); }

std::optional<std::string> read_file(const fs::path& file) {
    std::ifstream f(file, std::ios::binary);
    if (!f) return {};
    std::string all{std::istreambuf_iterator<char>(f), {}};
    return f.bad() ? std::nullopt : std::optional(std::move(all));
}

bool write_whole(const fs::path& file, std::string_view text) {
    std::error_code e;
    fs::create_directories(file.parent_path(), e);
    fs::path beside = file;
    beside += ".tmp";
    {
        const File f = create(beside);
        if (!f || std::fwrite(text.data(), 1, text.size(), f.get()) != text.size() || !on_the_disk(f.get())) return false;
    }
    fs::rename(beside, file, e);
    return !e;
}

Log::Log(fs::path file) : file_(std::move(file)) {
    std::error_code e;
    fs::create_directories(file_.parent_path(), e);
    if (const auto size = fs::file_size(file_, e); !e && size > 1'000'000) std::ofstream(file_, std::ios::trunc);
}

void Log::say(std::string_view text) const {
    std::string line = iso(now_ms()) + " " + std::string(text);
    std::ranges::replace_if(line, [](char c) { return c == '\n' || c == '\r'; }, ' ');
    line += '\n';
    std::ofstream(file_, std::ios::binary | std::ios::app).write(line.data(), static_cast<std::streamsize>(line.size()));
}

uint64_t now_ms() {
    using namespace std::chrono;
    return static_cast<uint64_t>(duration_cast<milliseconds>(system_clock::now().time_since_epoch()).count());
}
uint64_t now() { return now_ms() / 1000; }

std::string iso(uint64_t ms) {
    return std::format("{:%FT%T}Z", std::chrono::sys_time<std::chrono::milliseconds>(std::chrono::milliseconds(ms)));
}
}
