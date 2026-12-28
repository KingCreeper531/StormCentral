#include "dialog.h"
#include "address.h"
#include "words.h"
#include <commctrl.h>
#include <shellapi.h>
#include <vector>
#ifdef STORM_TESTS
#include <format>
#endif

namespace storm {
namespace {
struct Button {
    int id;
    std::string_view text;
};
int dialog(HWND over, std::string_view title, std::string_view why, std::initializer_list<Button> buttons, PCWSTR icon) {
    const auto head = win::wide(title), text = win::wide(why);
    std::vector<std::wstring> texts;
    for (const auto& b : buttons) texts.push_back(win::wide(b.text));
    std::vector<TASKDIALOG_BUTTON> all;
    for (size_t i = 0; i < texts.size(); i++) all.push_back({buttons.begin()[i].id, texts[i].c_str()});
    TASKDIALOGCONFIG c{};
    c.cbSize = sizeof c;
    c.hwndParent = over;
    c.dwFlags = TDF_ALLOW_DIALOG_CANCELLATION | TDF_POSITION_RELATIVE_TO_WINDOW | TDF_SIZE_TO_CONTENT;
    c.pszWindowTitle = L"Storm Central";
    c.pszMainIcon = icon;
    c.pszMainInstruction = head.c_str();
    c.pszContent = text.c_str();
    c.cButtons = static_cast<UINT>(all.size());
    c.pButtons = all.data();
    c.nDefaultButton = all.back().nButtonID;
    int pressed = 0;
    TaskDialogIndirect(&c, &pressed, nullptr, nullptr);
    return pressed;
}

#ifdef STORM_TESTS
/// STORM_ASK answers in place of a person, and what would have been said goes to the test.
std::optional<std::wstring> answer(const std::string& line) {
    const auto a = win::environment(L"STORM_ASK");
    DWORD n = 0;
    if (a) WriteFile(GetStdHandle(STD_OUTPUT_HANDLE), line.data(), static_cast<DWORD>(line.size()), &n, nullptr);
    return a;
}
#endif
}

bool ask(HWND over, std::string_view title, std::string_view why, std::string_view yes, std::string_view no) {
#ifdef STORM_TESTS
    if (const auto a = answer(std::format("ASK {} [{}]\n", title, yes))) return *a == L"yes";
#endif
    return dialog(over, title, why, {{100, yes}, {IDCANCEL, no}}, TD_WARNING_ICON) == 100;
}
void tell(HWND over, std::string_view title, std::string_view why) {
#ifdef STORM_TESTS
    if (answer(std::format("TELL {}: {}\n", title, why))) return;
#endif
    dialog(over, title, why, {{IDOK, words().ok}}, TD_INFORMATION_ICON);
}

void open_in_browser(std::string_view url) {
    if (const auto u = address::for_browser(url)) ShellExecuteW(nullptr, L"open", win::wide(*u).c_str(), nullptr, nullptr, SW_SHOWNORMAL);
}
void open_folder(const fs::path& at) { ShellExecuteW(nullptr, L"open", at.c_str(), nullptr, nullptr, SW_SHOWNORMAL); }
}
