// Asks for a file or an answer, with Windows' own HTTP, certificates and proxy settings. Takes as long as the network does.
#pragma once
#include <chrono>
#include <expected>
#include <initializer_list>
#include <map>
#include <memory>
#include <string>

namespace storm::http {
struct Request {
    std::string url;
    /// With a cookie in them no redirect is followed: whoever it's passed on to would get the sign-in.
    std::map<std::string, std::string> headers;
    /// A longer answer is none.
    size_t most = 0;
    std::chrono::seconds patience{30};
    /// Which of the answer's headers to bring along.
    std::initializer_list<const char*> bring;
};
struct Response {
    int status = 0;
    std::map<std::string, std::string> headers;
    std::string body;
};

/// Any thread may ask, several at once. Keeps no cookies and sends none by itself.
class Client {
public:
    explicit Client(const std::string& agent, bool https_only = true);
    /// Or why there's no answer.
    std::expected<Response, std::string> get(const Request& r) const;

private:
    struct Close { void operator()(void* h) const; };
    using Handle = std::unique_ptr<void, Close>;
    Handle session_;
    bool https_only_;
};
}
