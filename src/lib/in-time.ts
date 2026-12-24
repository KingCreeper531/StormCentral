/**
 * Code that a question to the server needs first, but not for longer than `ms`: null when it's late or couldn't be
 * loaded, and the caller does without it. A file can hang without ever failing, and nothing would be asked until then.
 * Once it was late, later calls don't wait for it again; they have it as soon as it's there.
 */
export function inTime<T>(load: () => Promise<T>, ms = 5_000): () => Promise<T | null> {
  let late = false;
  return () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const code = load().then(
      (m) => {
        late = false;
        return m;
      },
      () => null,
    );
    const limit = new Promise<null>((done) => {
      timer = setTimeout(
        () => {
          late = true;
          done(null);
        },
        late ? 0 : ms,
      );
    });
    return Promise.race([code, limit]).finally(() => clearTimeout(timer));
  };
}
