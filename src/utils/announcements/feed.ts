/**
 * Items of the signed announcement feed (spec Cointmu-ORG/CointMU-Bot#22),
 * and which of them this CLI shows. Kept free of ethers: it runs before every
 * command, on items that were verified when they were fetched.
 */

const CLI_PLATFORM = "cli";
const MS_PER_HOUR = 3_600_000;
const MS_PER_MINUTE = 60_000;
/** The bot re-signs at least hourly; an older feed may be a replay. */
export const MAX_FEED_AGE_MS = 24 * MS_PER_HOUR;
/** How far issuedAt may run ahead of this clock, for an unsynced PC. */
export const MAX_CLOCK_SKEW_MS = 10 * MS_PER_MINUTE;
const ANNOUNCEMENT_TYPES: ReadonlySet<string> = new Set([
  "info",
  "update",
  "maintenance",
  "warning",
]);
/** Same prefixes as the bot's ANNOUNCE_LINK_ALLOWLIST default. */
const OFFICIAL_LINK_PREFIXES: readonly string[] = [
  "https://docs.cointmu.net/",
  "https://github.com/Cointmu-ORG/",
];
const VERSION_RE = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/** One item, as the notice prints it. */
export interface FeedItem {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly message: string;
  readonly link: string | null;
}

/** What decides whether an item is shown now. */
export interface NoticeContext {
  readonly nowMs: number;
  /** This CLI's version, X.Y.Z. */
  readonly version: string;
}

interface ParsedItem extends FeedItem {
  readonly platforms: readonly string[];
  readonly minVersion: string | null;
  readonly maxVersion: string | null;
  readonly startAtMs: number;
  readonly endAtMs: number;
}

type Dict = Record<string, unknown>;

function asDict(value: unknown): Dict | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Dict)
    : null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** @returns The version, null when absent, undefined when malformed. */
function readVersion(value: unknown): string | null | undefined {
  if (value === undefined) return null;
  return typeof value === "string" && VERSION_RE.test(value)
    ? value
    : undefined;
}

/** @returns Epoch ms of an ISO 8601 time, or NaN. */
function readTime(value: unknown): number {
  return typeof value === "string" ? Date.parse(value) : Number.NaN;
}

/** @returns Whether a is a higher X.Y.Z than b; false if either is not X.Y.Z. */
function isNewerVersion(a: string, b: string): boolean {
  const left = VERSION_RE.exec(a)?.slice(1).map(Number);
  const right = VERSION_RE.exec(b)?.slice(1).map(Number);
  if (!left || !right) return false;
  const differing = left.findIndex((part, i) => part !== right[i]);
  return differing !== -1 && left[differing] > right[differing];
}

/**
 * @param url - An item's link.
 * @returns Whether it is https, written as the URL parser writes it (no
 *   credentials, port or dot segments), and under an official prefix.
 */
function isOfficialLink(url: string): boolean {
  const parsed = URL.parse(url);
  return (
    parsed !== null &&
    parsed.href === url &&
    OFFICIAL_LINK_PREFIXES.some((prefix) => url.startsWith(prefix))
  );
}

function parseItem(raw: unknown): ParsedItem | null {
  const item = asDict(raw);
  if (!item) return null;
  const { id, type, title, message, platforms, link } = item;
  const minVersion = readVersion(item.minVersion);
  const maxVersion = readVersion(item.maxVersion);
  const startAtMs = readTime(item.startAt);
  const endAtMs = readTime(item.endAt);
  const isValid =
    isNonEmptyString(id) &&
    typeof type === "string" &&
    ANNOUNCEMENT_TYPES.has(type) &&
    isNonEmptyString(title) &&
    typeof message === "string" &&
    Array.isArray(platforms) &&
    platforms.every((p) => typeof p === "string") &&
    minVersion !== undefined &&
    maxVersion !== undefined &&
    Number.isFinite(startAtMs) &&
    Number.isFinite(endAtMs) &&
    typeof item.dismissible === "boolean" &&
    (link === undefined || typeof link === "string");
  if (!isValid) return null;
  return {
    id,
    type,
    title,
    message,
    // An unofficial link is dropped, not the item.
    link: typeof link === "string" && isOfficialLink(link) ? link : null,
    platforms: platforms as string[],
    minVersion,
    maxVersion,
    startAtMs,
    endAtMs,
  };
}

function toFeedItem({ id, type, title, message, link }: ParsedItem): FeedItem {
  return { id, type, title, message, link };
}

/**
 * @param raw - One element of a feed's items.
 * @returns The item, or null when it breaks spec #22.
 */
export function parseFeedItem(raw: unknown): FeedItem | null {
  const item = parseItem(raw);
  return item && toFeedItem(item);
}

function isForThisCli(
  item: ParsedItem,
  { nowMs, version }: NoticeContext,
): boolean {
  return (
    item.platforms.includes(CLI_PLATFORM) &&
    item.startAtMs <= nowMs &&
    nowMs < item.endAtMs &&
    !(item.minVersion && isNewerVersion(item.minVersion, version)) &&
    !(item.maxVersion && isNewerVersion(version, item.maxVersion))
  );
}

/**
 * @param rawItems - The items of a verified feed.
 * @param context - The time and this CLI's version.
 * @returns The well-formed CLI items to show now, in feed order.
 */
export function selectNotices(
  rawItems: readonly unknown[],
  context: NoticeContext,
): FeedItem[] {
  return rawItems
    .map(parseItem)
    .filter((item): item is ParsedItem => item !== null)
    .filter((item) => isForThisCli(item, context))
    .map(toFeedItem);
}

/**
 * @param issuedAtMs - When the feed was signed.
 * @param nowMs - The current time.
 * @returns Whether the feed is at most 24 hours old and at most 10 minutes
 *   ahead of this clock.
 */
export function isFeedFresh(issuedAtMs: number, nowMs: number): boolean {
  return (
    nowMs - issuedAtMs <= MAX_FEED_AGE_MS &&
    issuedAtMs - nowMs <= MAX_CLOCK_SKEW_MS
  );
}
