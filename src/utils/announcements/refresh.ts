import { writeCache } from "./cache";
import { verifyFeed } from "./feedSignature";

export interface RefreshDeps {
  /** The admin address the feed must be signed by. */
  readonly signer: string;
  /** GET of the feed; rejects when it cannot be fetched. */
  readonly fetchFeed: () => Promise<unknown>;
  readonly now: () => number;
}

/**
 * Fetches and verifies the feed, then caches its items. Anything that fails
 * leaves the earlier cache as it was: a feed that cannot be fetched, or whose
 * pin or signature is wrong, never reaches a notice.
 * @param {RefreshDeps} deps - Signer, fetch and clock.
 * @returns {Promise<void>}
 * @throws {Error} When the fetch, the verification or the write fails.
 */
export async function refreshAnnouncements(deps: RefreshDeps): Promise<void> {
  const body = await deps.fetchFeed();
  const nowMs = deps.now();
  const feed = verifyFeed(body, deps.signer, nowMs);
  await writeCache({
    checkedAtMs: nowMs,
    issuedAtMs: feed.issuedAtMs,
    items: feed.items,
  });
}
