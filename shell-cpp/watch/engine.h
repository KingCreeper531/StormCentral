// QuickJS with its values counted by the compiler: nothing else in the app touches its C interface.
#pragma once
#include <functional>
#include <memory>
#include <quickjs.h>
#include <span>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace storm::watch {
/// A value of the engine's, given back when it goes out of sight.
class Value {
public:
    Value(JSContext* c, JSValue v) : c_(c), v_(v) {}
    Value(Value&& o) noexcept : c_(o.c_), v_(std::exchange(o.v_, JS_UNDEFINED)) {}
    Value& operator=(Value&&) = delete;
    ~Value() { JS_FreeValue(c_, v_); }
    JSValueConst get() const { return v_; }
    /// For the engine's functions that take it over.
    JSValue release() { return std::exchange(v_, JS_UNDEFINED); }

private:
    JSContext* c_;
    JSValue v_;
};

/// What a function of ours was called with. One that's missing is undefined.
class Args {
public:
    Args(JSContext* c, std::span<JSValueConst> all) : c_(c), all_(all) {}
    std::string text(size_t i) const;
    int id(size_t i) const { return static_cast<int>(number(i)); }
    double number(size_t i) const;
    bool is_nothing(size_t i) const { return i >= all_.size() || JS_IsNull(all_[i]) || JS_IsUndefined(all_[i]); }

private:
    JSContext* c_;
    std::span<JSValueConst> all_;
};

class Engine {
public:
    using Function = std::function<Value(Engine&, const Args&)>;
    /// `is_over` is asked while a script runs: true cuts it off.
    Engine(size_t memory, size_t stack, std::function<bool()> is_over);
    Engine(const Engine&) = delete;
    Engine& operator=(const Engine&) = delete;

    Value text(std::string_view s) { return {context_.get(), JS_NewStringLen(context_.get(), s.data(), s.size())}; }
    Value number(double n) { return {context_.get(), JS_NewFloat64(context_.get(), n)}; }
    Value boolean(bool b) { return {context_.get(), JS_NewBool(context_.get(), b)}; }
    Value null() { return {context_.get(), JS_NULL}; }

    /// These throw what the script threw.
    void run(const std::string& script);
    template <class... V> Value call(const char* name, V&&... with) {
        JSValueConst all[] = {JS_UNDEFINED, with.get()...};
        return call(name, std::span(all).subspan(1));
    }
    /// What was promised.
    void jobs();
    bool is_true(const Value& v) { return JS_ToBool(context_.get(), v.get()) == 1; }
    double as_number(const Value& v);

    /// A function of ours on the global object `on`. All of them have to be there before the script runs.
    void give(const char* on, const char* name, Function f);

private:
    Value call(const char* name, std::span<JSValueConst> with);
    Value checked(JSValue v);
    std::string trouble();
    static JSValue enter(JSContext* c, JSValueConst self, int argc, JSValueConst* argv, int which);

    std::function<bool()> is_over_;
    std::vector<Function> ours_;
    struct FreeRuntime { void operator()(JSRuntime* r) const { JS_FreeRuntime(r); } };
    struct FreeContext { void operator()(JSContext* c) const { JS_FreeContext(c); } };
    std::unique_ptr<JSRuntime, FreeRuntime> runtime_;
    std::unique_ptr<JSContext, FreeContext> context_;
};
}
