// Puts a new version's folder in the old one's place. At every moment one of the two is whole, and `mend` finds it after a
// power cut: `dir` is what shortcuts and the login entry start, `fresh` waits beside it, `previous` is what was there.
#pragma once
#include "files.h"
#include <expected>

namespace storm {
struct Folders {
    fs::path dir, fresh, previous;
    /// The program in it: a folder without it is no app.
    fs::path program;
    using Done = std::expected<void, std::string>;

    static Folders beside(const fs::path& dir, const fs::path& program);
    /// `tries` times, half a second apart: a virus scanner or a process on its way out can hold a file for a while.
    Done swap(int tries) const;
    /// Back to what was there before. The version that's left behind goes.
    Done back(int tries) const;
    /// After a cut between the two renames nothing is in the app's place: whichever is whole goes there. True if it had to.
    std::expected<bool, std::string> mend() const;

private:
    bool is_app(const fs::path& d) const;
};
}
