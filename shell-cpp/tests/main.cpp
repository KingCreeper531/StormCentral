#include "test.h"
#include <chrono>

namespace storm::test {
Dir::Dir() {
    static int n = 0;
    static const auto start = std::chrono::steady_clock::now().time_since_epoch().count();
    path = fs::temp_directory_path() / ("storm-test-" + std::to_string(start) + "-" + std::to_string(n++));
    fs::create_directories(path);
}
}

int main() {
    using namespace storm::test;
    for (const auto& t : all()) {
        const int before = failed;
        try {
            t.run();
        } catch (const std::exception& e) {
            check(false, "nothing is thrown", e.what());
        }
        std::cout << (failed == before ? "ok     " : "FAILED ") << t.name << '\n';
    }
    std::cout << all().size() << " tests, " << failed << " failed\n";
    return failed ? 1 : 0;
}
