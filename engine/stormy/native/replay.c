/*
 * Runs calls that were written down (../measure.ts) again, on one core and on all of them, and checks that the memory they
 * leave is the same. Every call gets a memory of its own, filled before the clock starts, so only the program is timed.
 *
 *   replay CALLS THREADS TIMES LIBRARY SYMBOL
 *
 * CALLS: "STCALLS1", then per call: chain, function, inputs, results (4 x u32), bytes of state, bytes of memory (2 x u32),
 * a sum over the memory and results expected (u64), the inputs, the state, the memory. Calls of one chain follow each other.
 */
#define _GNU_SOURCE
#include "stormy.h"
#include <dlfcn.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>

typedef struct { uint32_t chain, fn, args, rets, state, bytes; uint64_t want; } head;
typedef struct { head h; const double *args; const uint8_t *state, *mem; st_vm *vm; double rets[16]; } call;
static const st_program *program;
static call *calls;
static int count, *chains, chained;
static atomic_int next;
static pthread_barrier_t ready;

static void die(const char *what) { fprintf(stderr, "replay: %s\n", what); exit(1); }
static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec * 1e3 + t.tv_nsec / 1e6; }
static uint64_t sum(uint64_t h, const void *data, size_t n) {
  const uint8_t *b = data;
  for (size_t i = 0; i < n; i++) h = (h ^ b[i]) * 1099511628211ull;
  return h;
}
static void prepare(call *c) {
  if (!c->vm && !(c->vm = st_open(program))) die("no memory");
  if (!st_grow(c->vm, (uint64_t)c->h.bytes + ST_PAD)) die("no memory");
  memcpy(c->vm->mem, c->mem, c->h.bytes);
  memcpy((uint8_t *)c->vm + sizeof(st_vm), c->state, c->h.state);
  c->vm->top = c->h.bytes;
}
static void *work(void *unused) {
  (void)unused;
  pthread_barrier_wait(&ready);
  for (int k; (k = atomic_fetch_add(&next, 1)) < chained;)
    for (int i = chains[k]; i < count && calls[i].h.chain == calls[chains[k]].h.chain; i++)
      if (program->fns[calls[i].h.fn].call(calls[i].vm, calls[i].args, calls[i].rets)) die("a program stopped");
  pthread_barrier_wait(&ready);
  return NULL;
}
int main(int n, char **a) {
  if (n != 6) die("CALLS THREADS TIMES LIBRARY SYMBOL");
  FILE *f = fopen(a[1], "rb");
  if (!f) die("no such file");
  fseek(f, 0, SEEK_END);
  const size_t size = (size_t)ftell(f);
  rewind(f);
  uint8_t *file = aligned_alloc(64, (size + 63) & ~(size_t)63);
  if (!file || fread(file, 1, size, f) != size || size < 8 || memcmp(file, "STCALLS1", 8)) die("not a file of calls");
  void *lib = dlopen(a[4], RTLD_NOW);
  if (!lib || !(program = dlsym(lib, a[5]))) die(dlerror());
  for (size_t at = 8; at + sizeof(head) <= size;) {
    calls = realloc(calls, (size_t)(count + 1) * sizeof *calls);
    chains = realloc(chains, (size_t)(count + 1) * sizeof *chains);
    call *c = &calls[count];
    memset(c, 0, sizeof *c);
    memcpy(&c->h, file + at, sizeof(head));
    at += sizeof(head);
    const size_t more = c->h.args * 8ull + ((c->h.state + 7ull) & ~7ull) + ((c->h.bytes + 7ull) & ~7ull);
    if (more > size - at || c->h.fn >= (uint32_t)program->count || c->h.rets > 16 || c->h.state + sizeof(st_vm) > program->bytes) die("a damaged file of calls");
    c->args = (const double *)(file + at);
    c->state = file + at + c->h.args * 8;
    c->mem = c->state + ((c->h.state + 7ull) & ~7ull);
    at += more;
    if (!count || calls[count - 1].h.chain != c->h.chain) chains[chained++] = count;
    count++;
  }
  const int threads = atoi(a[2]), times = atoi(a[3]);
  double best = 1e300;
  for (int t = 0; t < times; t++) {
    for (int i = 0; i < count; i++) prepare(&calls[i]);
    atomic_store(&next, 0);
    pthread_barrier_init(&ready, NULL, (unsigned)threads + 1);
    pthread_t *th = malloc((size_t)threads * sizeof *th);
    for (int i = 0; i < threads; i++) pthread_create(&th[i], NULL, work, NULL);
    pthread_barrier_wait(&ready);
    const double from = now();
    pthread_barrier_wait(&ready);
    const double took = now() - from;
    for (int i = 0; i < threads; i++) pthread_join(th[i], NULL);
    pthread_barrier_destroy(&ready);
    free(th);
    if (took < best) best = took;
  }
  int wrong = 0;
  for (int i = 0; i < count; i++) {
    const call *c = &calls[i];
    if (sum(sum(14695981039346656037ull, c->vm->mem, c->h.bytes), c->rets, c->h.rets * 8ull) == c->h.want) continue;
    wrong++;
    fprintf(stderr, "call %d, %s: not as before\n", i, program->fns[c->h.fn].name);
  }
  printf("{\"ms\":%.3f,\"calls\":%d,\"chains\":%d,\"wrong\":%d}\n", best, count, chained, wrong);
  return 0;
}
