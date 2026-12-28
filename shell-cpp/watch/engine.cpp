#include "engine.h"
#include <cmath>

namespace storm::watch {
namespace {
std::string text_of(JSContext* c, JSValueConst v) {
    size_t n = 0;
    const auto free = [c](const char* s) { JS_FreeCString(c, s); };
    const std::unique_ptr<const char, decltype(free)> s(JS_ToCStringLen(c, &n, v), free);
    if (s) return {s.get(), n};
    // It couldn't be made one: that trouble is over with it.
    JS_FreeValue(c, JS_GetException(c));
    return {};
}
}

std::string Args::text(size_t i) const { return is_nothing(i) ? "" : text_of(c_, all_[i]); }
double Args::number(size_t i) const {
    double n = 0;
    if (i >= all_.size() || !JS_IsNumber(all_[i]) || JS_ToFloat64(c_, &n, all_[i]) != 0 || !std::isfinite(n)) return 0;
    return n;
}

Engine::Engine(size_t memory, size_t stack, std::function<bool()> is_over) : is_over_(std::move(is_over)), runtime_(JS_NewRuntime()) {
    if (!runtime_) throw std::runtime_error("no memory for the engine");
    JS_SetMemoryLimit(runtime_.get(), memory);
    JS_SetMaxStackSize(runtime_.get(), stack);
    JS_SetInterruptHandler(runtime_.get(), [](JSContext*, void* me) { return static_cast<Engine*>(me)->is_over_() ? 1 : 0; }, this);
    context_.reset(JS_NewContext(runtime_.get()));
    if (!context_) throw std::runtime_error("no memory for the engine");
    JS_SetContextOpaque(context_.get(), this);
}

/// Every function of ours comes in here. Nothing of C++ may be thrown through the engine, which is C.
JSValue Engine::enter(JSContext* c, JSValueConst, int argc, JSValueConst* argv, int which) {
    auto& me = *static_cast<Engine*>(JS_GetContextOpaque(c));
    try {
        return me.ours_.at(static_cast<size_t>(which))(me, Args(c, {argv, static_cast<size_t>(argc)})).release();
    } catch (const std::exception& e) {
        return JS_ThrowInternalError(c, "%s", e.what());
    }
}

void Engine::give(const char* on, const char* name, Function f) {
    JSContext* c = context_.get();
    const Value global = checked(JS_GetGlobalObject(c));
    Value object = checked(JS_GetPropertyStr(c, global.get(), on));
    if (!JS_IsObject(object.get())) {
        checked(JS_NewBool(c, JS_SetPropertyStr(c, global.get(), on, JS_NewObject(c)) >= 0));
        return give(on, name, std::move(f));
    }
    ours_.push_back(std::move(f));
    Value made = checked(JS_NewCFunctionMagic(c, enter, name, 0, JS_CFUNC_generic_magic, static_cast<int>(ours_.size() - 1)));
    if (JS_SetPropertyStr(c, object.get(), name, made.release()) < 0) throw std::runtime_error(trouble());
}

std::string Engine::trouble() {
    const Value e(context_.get(), JS_GetException(context_.get()));
    return text_of(context_.get(), e.get());
}
Value Engine::checked(JSValue v) {
    if (JS_IsException(v)) throw std::runtime_error(trouble());
    return {context_.get(), v};
}

void Engine::run(const std::string& script) { checked(JS_Eval(context_.get(), script.c_str(), script.size(), "watch.js", JS_EVAL_TYPE_GLOBAL)); }

Value Engine::call(const char* name, std::span<JSValueConst> with) {
    JSContext* c = context_.get();
    const Value global = checked(JS_GetGlobalObject(c));
    const Value f = checked(JS_GetPropertyStr(c, global.get(), name));
    return checked(JS_Call(c, f.get(), JS_UNDEFINED, static_cast<int>(with.size()), with.data()));
}

void Engine::jobs() {
    // One that throws has nobody left who listens; the next go on.
    JSContext* c = nullptr;
    for (int left; (left = JS_ExecutePendingJob(runtime_.get(), &c)) != 0;)
        if (left < 0) (void)trouble();
}

double Engine::as_number(const Value& v) {
    double n = 0;
    return JS_ToFloat64(context_.get(), &n, v.get()) == 0 && std::isfinite(n) ? n : 0;
}
}
