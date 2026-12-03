// The background announcement refresh: started detached, with no stdio, by
// utils/announcements/notice.ts at most every 6 hours. It fetches the feed
// over the pinned connection, verifies its signature and rewrites the cache.
// A failure leaves the earlier cache; the next try is 6 hours later.
import { fetchPinnedJson } from "./utils/announcements/pinnedFetch";
import { refreshAnnouncements } from "./utils/announcements/refresh";
import {
  embeddedSigner,
  FEED_CA,
  FEED_PIN,
  FEED_URL,
  FETCH_TIMEOUT_MS,
  MAX_FEED_BYTES,
} from "./utils/announcements/source";

const signer = embeddedSigner();
if (signer) {
  refreshAnnouncements({
    signer,
    fetchFeed: () =>
      fetchPinnedJson(FEED_URL, {
        ca: FEED_CA,
        pin: FEED_PIN,
        timeoutMs: FETCH_TIMEOUT_MS,
        maxBytes: MAX_FEED_BYTES,
      }),
    now: Date.now,
  }).catch(() => {
    // Nobody reads this process's output; the exit code is the only report.
    process.exitCode = 1;
  });
}
