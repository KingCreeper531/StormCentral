/* What the plugin's engine asks of Android's system libraries and the usual C library here doesn't have (check.sh). */
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

char __sF[1024];
int *__errno(void) { return __errno_location(); }
void __assert2(const char *file, int line, const char *function, const char *message) {
  fprintf(stderr, "%s:%d %s: %s\n", file, line, function, message);
  abort();
}
void android_set_abort_message(const char *message) { fprintf(stderr, "%s\n", message); }
int __android_log_write(int priority, const char *tag, const char *text) { return 0; }
void *__memchr_chk(const void *s, int c, size_t n, size_t size) { return memchr(s, c, n); }
char *__strchr_chk(const char *s, int c, size_t size) { return strchr(s, c); }
char *__strrchr_chk(const char *s, int c, size_t size) { return strrchr(s, c); }
size_t __strlen_chk(const char *s, size_t size) { return strlen(s); }
