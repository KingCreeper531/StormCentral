/** What `p` brings within `ms`; null when it's late or fails. */
export function soon<T>(p: Promise<T>, ms: number, onLate?: () => void): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<null>((done) => {
    timer = setTimeout(() => {
      onLate?.();
      done(null);
    }, ms);
  });
  return Promise.race([p.catch(() => null), limit]).finally(() => clearTimeout(timer));
}

/**
 * Code that a question to the server needs first, but not for longer than `ms`: null when it's late or couldn't be
 * loaded, and the caller does without it. A file can hang without ever failing, and nothing would be asked until then.
 * Once it was late, later calls don't wait for it again; they have it as soon as it's there.
 */
export function inTime<T>(load: () => Promise<T>, ms = 5_000): () => Promise<T | null> {
  let late = false;
  return () => {
    const code = load();
    code.then(
      () => (late = false),
      () => {},
    );
    return soon(code, late ? 0 : ms, () => (late = true));
  };
}
