// New versions, from the project's releases on GitHub: latest.yml, which the Electron app's updater reads as well, so that one
// file tells both.
#pragma once
#include <compare>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>

namespace storm::releases {
/// Compares part by part as numbers, so 0.10.0 is newer than 0.9.0. A leading v and what follows - or + don't count.
std::strong_ordering compare(std::string_view a, std::string_view b);

struct Update {
    std::string version;
    /// The installer's file name in the same release.
    std::string file;
    /// 64 bytes.
    std::string sha512;
    std::optional<uint64_t> size;
};
/// Reads latest.yml: `version`, and of its files the one that ends as ours does. Only the few lines that electron-builder
/// writes and shell-cpp/build.mjs does; anything else is no feed.
std::optional<Update> feed(std::string_view text, std::string_view ending);
/// `sha512` makes the sum (win/sha.h).
bool is_intact(std::string_view file, const Update& u, std::string (*sha512)(std::string_view));

/// "KingCreeper531/StormCentral" and nothing that could change the address it's put into.
bool is_repo(std::string_view repo);
}
