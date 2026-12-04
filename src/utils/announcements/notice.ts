import { spawn } from "child_process";
import { existsSync } from "fs";
import * as path from "path";
import type { Command } from "commander";
import { readPkg } from "../pkg";
import { readCache, writeCache, type AnnouncementCache } from "./cache";
import { isFeedFresh, selectNotices, type FeedItem } from "./feed";
import { embeddedSigner } from "./source";

/**
 * Prints admin announcements (issue #303) on stderr before a command runs,
 * from the cache only. When the cache is 6 hours old, a detached process
 * (announcementRefresh.ts) fetches and verifies a new feed for the next run,
 * so no command ever waits on the network.
 */

const MS_PER_HOUR = 3_600_000;
const REFRESH_INTERVAL_MS = 6 * MS_PER_HOUR;
/** Built next to index.js by tsup (tsup.config.ts). */
const REFRESH_SCRIPT = "announcementRefresh.js";
const RESET = "\x1b[0m";
/** SGR colour per type, as spec Cointmu-ORG/CointMU-Bot#22 lists them. */
const TYPE_SGR: Readonly<Record<string, string>> = {
  info: "34",
  update: "32",
  maintenance: "33",
  warning: "31",
};
/** Last C0 control; DEL to the last C1 control is the other control range. */
const C0_LAST = 0x1f;
const DEL = 0x7f;
const C1_LAST = 0x9f;
/** CI values that mean "not CI", as update-notifier reads them. */
const CI_OFF = new Set(["0", "false"]);
/** cmu's own switch, read like CMU_NO_UPDATE_CHECK: only "1" turns it off. */
const OPT_OUT_ENV = "CMU_NO_ANNOUNCEMENTS";

export interface NoticeOptions {
  /** The admin address; null in a build without one (no announcements). */
  readonly signer: string | null;
  /** Starts the background refresh; must not wait for it. */
  readonly startRefresh: () => void;
  readonly now: () => number;
}

/**
 * Whether a notice may be printed: not switched off with
 * CMU_NO_ANNOUNCEMENTS=1, stderr is a terminal, NO_COLOR is not set
 * (no-color.org: any non-empty value), this is not CI, and the command is not
 * printing JSON.
 * @param {NodeJS.ProcessEnv} env - The environment.
 * @param {{isTTY?: boolean}} stream - The stream the notice goes to.
 * @param {boolean} isJsonOutput - Whether the command was given --json.
 * @returns {boolean} True when the notice may be shown.
 */
export function isNoticeWanted(
  env: NodeJS.ProcessEnv,
  stream: { isTTY?: boolean },
  isJsonOutput: boolean,
): boolean {
  const isCi =
    (env.CI !== undefined || env.CONTINUOUS_INTEGRATION !== undefined) &&
    !CI_OFF.has(env.CI ?? "");
  return (
    env[OPT_OUT_ENV] !== "1" &&
    stream.isTTY === true &&
    !env.NO_COLOR &&
    !isCi &&
    !isJsonOutput
  );
}

/**
 * Replaces C0 and C1 controls with spaces: an escape sequence or line break
 * from the feed must not reach the terminal, however the feed was signed.
 * @param {string} text - Feed text.
 * @returns {string} The text, one line, with no controls.
 */
function clean(text: string): string {
  return Array.from(text, (char) => {
    const code = char.codePointAt(0) ?? 0;
    return code <= C0_LAST || (code >= DEL && code <= C1_LAST) ? " " : char;
  }).join("");
}

/**
 * @param {FeedItem} item - A verified CLI item.
 * @returns {string} One line: the type in its colour, title, message, link.
 */
export function formatNotice(item: FeedItem): string {
  const sgr = TYPE_SGR[item.type] ?? "0";
  const link = item.link ? ` ${clean(item.link)}` : "";
  return `\x1b[${sgr}m[${item.type}]${RESET} ${clean(item.title)}: ${clean(item.message)}${link}`;
}

function printNotices(cache: AnnouncementCache | null, nowMs: number): void {
  if (cache?.issuedAtMs == null || !isFeedFresh(cache.issuedAtMs, nowMs)) {
    return;
  }
  const context = { nowMs, version: readPkg().version };
  for (const item of selectNotices(cache.items, context)) {
    console.error(formatNotice(item));
  }
}

async function showNotices(options: NoticeOptions): Promise<void> {
  const nowMs = options.now();
  const cache = await readCache();
  printNotices(cache, nowMs);
  if (cache && nowMs - cache.checkedAtMs < REFRESH_INTERVAL_MS) return;
  // Recorded before the start, so a run of commands starts one refresh, and
  // an unreachable feed (off campus) is tried again only after the interval.
  await writeCache({
    checkedAtMs: nowMs,
    issuedAtMs: cache?.issuedAtMs ?? null,
    items: cache?.items ?? [],
  });
  options.startRefresh();
}

/**
 * Starts announcementRefresh.js detached, with no stdio, and lets cmu exit
 * without waiting for it.
 * @returns {void}
 */
function spawnRefresh(): void {
  const script = path.join(__dirname, REFRESH_SCRIPT);
  // Unbundled runs (ts-node) have no refresh script.
  if (!existsSync(script)) return;
  const child = spawn(process.execPath, [script], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  // A refresh that cannot start is retried after the interval (issue #303:
  // announcements never fail a command).
  child.on("error", () => {});
  child.unref();
}

function defaultOptions(): NoticeOptions {
  return {
    signer: embeddedSigner(),
    startRefresh: spawnRefresh,
    now: Date.now,
  };
}

/**
 * Shows cached announcements before every command's action.
 * @param {Command} program - The root `cmu` program.
 * @param {NoticeOptions} [options] - Signer, refresh starter and clock.
 * @returns {void}
 */
export function registerAnnouncementNotice(
  program: Command,
  options: NoticeOptions = defaultOptions(),
): void {
  program.hook("preAction", async (_root, action) => {
    const isJsonOutput = action.optsWithGlobals().json === true;
    if (
      !options.signer ||
      !isNoticeWanted(process.env, process.stderr, isJsonOutput)
    ) {
      return;
    }
    try {
      await showNotices(options);
    } catch {
      // Issue #303: a cache or refresh failure must never fail or hold up the
      // command. The notice is skipped; the cache is rewritten by a refresh.
    }
  });
}
