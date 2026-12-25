import { headOf } from "./head-of";
import { pageIsOld } from "./old-page";

/** One of this version's own files, as the bundler names it when it couldn't load it. */
const FILE = /\/_next\/static\/[^\s"')]+/;
const PATIENCE_MS = 3000;

/**
 * Whether code didn't load because the server no longer has the file: the page is from an older version of the app (its
 * files are kept for a few days, vps/app-deploy.sh). Then trying again doesn't help, and loading the page again does.
 * Without a connection, or when the server is down, it isn't known: false.
 */
export async function fileGone(err: unknown): Promise<boolean> {
  const file = FILE.exec(err instanceof Error ? err.message : "")?.[0];
  if (!file) return false;
  const status = (await headOf(file, PATIENCE_MS))?.status;
  const gone = status === 404 || status === 410;
  if (gone) pageIsOld();
  return gone;
}
