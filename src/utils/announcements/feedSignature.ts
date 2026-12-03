import { verifyMessage } from "ethers";
import { isFeedFresh } from "./feed";

/**
 * Verifies the signed announcement feed. The bot serves {payload, signature,
 * signer}; payload is the exact string it signed with EIP-191 personal_sign,
 * so it is verified before it is parsed. Runs only in the background refresh:
 * ethers stays off the path of every command.
 */

const FEED_VERSION = 1;

/** Why a whole feed was rejected. */
export const FeedRejectReason = {
  BAD_ENVELOPE: "bad_envelope",
  BAD_SIGNATURE: "bad_signature",
  BAD_PAYLOAD: "bad_payload",
  STALE: "stale",
} as const;

export type FeedRejectReason =
  (typeof FeedRejectReason)[keyof typeof FeedRejectReason];

export class FeedRejectedError extends Error {
  constructor(
    readonly reason: FeedRejectReason,
    detail: string,
  ) {
    super(`announcement feed rejected (${reason}): ${detail}`);
    this.name = "FeedRejectedError";
  }
}

/** A feed whose signature, version and age passed. Items are not yet parsed. */
export interface VerifiedFeed {
  readonly issuedAtMs: number;
  readonly items: unknown[];
}

type Dict = Record<string, unknown>;

function asDict(value: unknown): Dict | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Dict)
    : null;
}

function recoverSigner(payload: string, signature: string): string {
  try {
    return verifyMessage(payload, signature);
  } catch {
    // ethers' own message adds nothing for the user: the feed is just not ours.
    throw new FeedRejectedError(
      FeedRejectReason.BAD_SIGNATURE,
      "malformed signature",
    );
  }
}

function parsePayload(payload: string, nowMs: number): VerifiedFeed {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    throw new FeedRejectedError(FeedRejectReason.BAD_PAYLOAD, "not JSON");
  }
  const feed = asDict(parsed);
  const issuedAtMs =
    typeof feed?.issuedAt === "string" ? Date.parse(feed.issuedAt) : Number.NaN;
  if (
    !feed ||
    feed.version !== FEED_VERSION ||
    !Number.isFinite(issuedAtMs) ||
    !Array.isArray(feed.items)
  ) {
    throw new FeedRejectedError(
      FeedRejectReason.BAD_PAYLOAD,
      `not a version ${FEED_VERSION} feed`,
    );
  }
  if (!isFeedFresh(issuedAtMs, nowMs)) {
    throw new FeedRejectedError(
      FeedRejectReason.STALE,
      `issued at ${String(feed.issuedAt)}`,
    );
  }
  return { issuedAtMs, items: feed.items };
}

/**
 * @param body - The parsed JSON response of GET /v1/announcements.
 * @param signer - The admin address embedded at build time. The response's
 *   own `signer` field is ignored.
 * @param nowMs - The current time.
 * @returns The feed's issuedAt and raw items.
 * @throws {FeedRejectedError} When the envelope, signature or payload is bad,
 *   or the feed is older than 24 hours or more than 10 minutes ahead.
 */
export function verifyFeed(
  body: unknown,
  signer: string,
  nowMs: number,
): VerifiedFeed {
  const envelope = asDict(body);
  const payload = envelope?.payload;
  const signature = envelope?.signature;
  if (typeof payload !== "string" || typeof signature !== "string") {
    throw new FeedRejectedError(
      FeedRejectReason.BAD_ENVELOPE,
      "payload or signature missing",
    );
  }
  const recovered = recoverSigner(payload, signature);
  if (recovered.toLowerCase() !== signer.toLowerCase()) {
    throw new FeedRejectedError(
      FeedRejectReason.BAD_SIGNATURE,
      `signed by ${recovered}`,
    );
  }
  return parsePayload(payload, nowMs);
}
