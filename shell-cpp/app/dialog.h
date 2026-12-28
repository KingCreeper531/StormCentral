// Questions and news of the app's own, in a window of Windows'.
#pragma once
#include "win.h"

namespace storm {
/// True for `yes`. Escape and closing it are `no`, which is also what Enter presses.
bool ask(HWND over, std::string_view title, std::string_view why, std::string_view yes, std::string_view no);
void tell(HWND over, std::string_view title, std::string_view why);
/// In the person's own browser or mail program.
void open_in_browser(std::string_view url);
/// A folder, or a file in the program it's for.
void open_folder(const fs::path& at);
}
