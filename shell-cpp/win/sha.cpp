#include "sha.h"
#include <windows.h>
#include <bcrypt.h>

namespace storm::win {
std::string sha512(std::string_view s) {
    std::string sum(64, '\0');
    auto* const from = reinterpret_cast<PUCHAR>(const_cast<char*>(s.data()));
    if (s.size() > ULONG_MAX || BCryptHash(BCRYPT_SHA512_ALG_HANDLE, nullptr, 0, from, static_cast<ULONG>(s.size()), reinterpret_cast<PUCHAR>(sum.data()), static_cast<ULONG>(sum.size())) != 0) return {};
    return sum;
}
}
