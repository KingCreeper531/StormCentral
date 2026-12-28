#include "instance.h"
#include "json.h"
#include "win.h"
#include <format>
#include <thread>

namespace storm {
namespace {
constexpr size_t MOST = 32'000;

/// One per person: two accounts on a PC each have their own app. The other shell has the same name for it.
std::wstring name(const fs::path& data) {
    std::wstring low = data.wstring();
    CharLowerBuffW(low.data(), static_cast<DWORD>(low.size()));
    uint64_t sum = 0xcbf29ce484222325;
    for (const char c : win::narrow(low)) sum = (sum ^ static_cast<unsigned char>(c)) * 0x100000001b3;
    return std::format(L"\\\\.\\pipe\\storm-central-{:x}", sum);
}

/// Only this person's programs may write to it: that's how Windows makes a pipe when nothing else is said.
win::Handle listen(const std::wstring& name, DWORD first) {
    return win::handle(CreateNamedPipeW(name.c_str(), PIPE_ACCESS_DUPLEX | first, PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS, PIPE_UNLIMITED_INSTANCES, 0, 4096, 0, nullptr));
}

bool tell(const std::wstring& name, const StartWords& args) {
    // It's between two others for a moment.
    for (int i = 0; i < 20; i++) {
        const win::Handle pipe = win::handle(CreateFileW(name.c_str(), GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION, nullptr));
        const std::string line = say(Json(args)) + "\n";
        DWORD n = 0;
        if (pipe) return WriteFile(pipe.get(), line.data(), static_cast<DWORD>(line.size()), &n, nullptr) && n == line.size();
        if (GetLastError() != ERROR_PIPE_BUSY) return false;
        WaitNamedPipeW(name.c_str(), 250);
    }
    return false;
}

StartWords read(HANDLE pipe) {
    std::string line;
    char some[4096];
    for (DWORD n = 0; line.size() < MOST && line.find('\n') == line.npos && ReadFile(pipe, some, sizeof some, &n, nullptr) && n;) line.append(some, n);
    const Json all = parse(line.substr(0, line.find('\n')));
    StartWords args;
    if (all.is_array())
        for (const auto& a : all) args.push_back(text_or(a));
    return args;
}
}

bool claim(const fs::path& data, const StartWords& args, std::function<void(StartWords)> on) {
    const auto at = name(data);
    win::Handle first = listen(at, FILE_FLAG_FIRST_PIPE_INSTANCE);
    if (!first) {
        // The other one may come to the front in place of this.
        AllowSetForegroundWindow(ASFW_ANY);
        return !tell(at, args);
    }
    std::thread([at, on = std::move(on), pipe = std::move(first)]() mutable {
        for (;;) {
            const bool came = pipe && (ConnectNamedPipe(pipe.get(), nullptr) || GetLastError() == ERROR_PIPE_CONNECTED);
            // The next can come while this one is read.
            win::Handle next = listen(at, 0);
            if (came) on(read(pipe.get()));
            else Sleep(200);
            pipe = std::move(next);
        }
    }).detach();
    return true;
}
}
