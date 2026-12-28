// One app at a time. A second start hands its words to the first and ends, so a shortcut or a stormcentral:// link brings back
// a window that's in the tray.
#pragma once
#include "files.h"
#include <functional>
#include <vector>

namespace storm {
using StartWords = std::vector<std::string>;
/// False: another one runs, and has been told. `on` gets the words of every later start, on a thread of its own.
bool claim(const fs::path& data, const StartWords& args, std::function<void(StartWords)> on);
}
