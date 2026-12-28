// Just enough to test with: every TEST runs, every CHECK that fails says where.
#pragma once
#include "files.h"
#include <iostream>
#include <source_location>
#include <vector>

namespace storm::test {
struct Test {
    const char* name;
    void (*run)();
};
inline std::vector<Test>& all() {
    static std::vector<Test> tests;
    return tests;
}
inline int failed = 0;
struct Add {
    Add(const char* name, void (*run)()) { all().push_back({name, run}); }
};
inline bool check(bool is, const char* what, std::string_view more = {}, std::source_location at = std::source_location::current()) {
    if (is) return true;
    failed++;
    std::cout << "  FAILED: " << what << ' ' << more << " (" << at.file_name() << ':' << at.line() << ")\n";
    return false;
}

/// A folder for one test, gone afterwards.
struct Dir {
    fs::path path;
    Dir();
    ~Dir() {
        std::error_code e;
        fs::remove_all(path, e);
    }
    Dir(const Dir&) = delete;
};
}
#define TEST(name) static void name(); static const ::storm::test::Add add_##name(#name, name); static void name()
#define CHECK(...) ::storm::test::check(static_cast<bool>(__VA_ARGS__), #__VA_ARGS__)
/// The second says for which of many it failed.
#define CHECK_FOR(what, ...) ::storm::test::check(static_cast<bool>(__VA_ARGS__), #__VA_ARGS__, what)
