import { randomBytes } from "crypto";
import { chmod, readFile, rename, rm, writeFile } from "fs/promises";
import { homedir } from "os";
import * as path from "path";

/**
 * The last verified announcement feed and when a refresh was last tried, in
 * ~/.cmu-announcements.json. The background refresh writes the feed; every
 * command reads it, so the notice never waits on the network.
 */

const CACHE_FILE_NAME = ".cmu-announcements.json";
const TMP_SUFFIX_BYTES = 4;
/** Owner read/write only, like the other ~/.cmu-* files. */
const CACHE_FILE_MODE = 0o600;

export interface AnnouncementCache {
  /** When a refresh was last started; it is not retried for 6 hours. */
  readonly checkedAtMs: number;
  /** issuedAt of the cached feed; null before the first verified feed. */
  readonly issuedAtMs: number | null;
  /** The verified feed's items, as signed. */
  readonly items: readonly unknown[];
}

/**
 * Resolved per call: tests point HOME at a temp directory.
 * @returns {string} Absolute path of the cache file.
 */
export function getCacheFilePath(): string {
  return path.join(homedir(), CACHE_FILE_NAME);
}

function isCache(value: unknown): value is AnnouncementCache {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const { checkedAtMs, issuedAtMs, items } = value as Record<string, unknown>;
  return (
    typeof checkedAtMs === "number" &&
    (issuedAtMs === null || typeof issuedAtMs === "number") &&
    Array.isArray(items)
  );
}

/**
 * @returns {Promise<AnnouncementCache | null>} The cache, or null when it is
 *   missing, unreadable or not in this shape: the caller then refreshes.
 */
export async function readCache(): Promise<AnnouncementCache | null> {
  let text: string;
  try {
    text = await readFile(getCacheFilePath(), "utf8");
  } catch {
    // Missing or unreadable is the same as no cache: a refresh rewrites it.
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    return isCache(parsed) ? parsed : null;
  } catch {
    // A torn or hand-edited file: also rewritten by the next refresh.
    return null;
  }
}

/**
 * Replaces the cache atomically, owner read/write only: written next to it
 * and renamed over it, so a reader never sees half a file.
 * @param {AnnouncementCache} cache - What to store.
 * @returns {Promise<void>}
 * @throws {Error} When the file cannot be written.
 */
export async function writeCache(cache: AnnouncementCache): Promise<void> {
  const filePath = getCacheFilePath();
  const tmpPath = `${filePath}.${process.pid}.${randomBytes(TMP_SUFFIX_BYTES).toString("hex")}.tmp`;
  try {
    await writeFile(tmpPath, `${JSON.stringify(cache)}\n`, {
      mode: CACHE_FILE_MODE,
      flag: "wx",
    });
    // The mode above is filtered through the umask; this is not.
    await chmod(tmpPath, CACHE_FILE_MODE);
    await rename(tmpPath, filePath);
  } catch (error) {
    await rm(tmpPath, { force: true });
    throw error;
  }
}
