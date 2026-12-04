import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Command } from "commander";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getCacheFilePath,
  readCache,
  writeCache,
} from "../../../src/utils/announcements/cache";
import {
  formatNotice,
  registerAnnouncementNotice,
} from "../../../src/utils/announcements/notice";

const NOW_MS = Date.parse("2026-12-03T21:00:00+07:00");
const HOUR_MS = 3_600_000;
const SIGNER = "0x00000000000000000000000000000000000000aa";
const realStderrTTY = process.stderr.isTTY;

const ITEM = {
  id: "a1",
  type: "maintenance",
  title: "RPC restart",
  message: "The node restarts at 23:00.",
  platforms: ["cli"],
  startAt: "2026-12-03T20:00:00+07:00",
  endAt: "2026-12-03T22:00:00+07:00",
  dismissible: true,
};
const FRESH = {
  checkedAtMs: NOW_MS - HOUR_MS,
  issuedAtMs: NOW_MS - HOUR_MS,
  items: [ITEM],
};

let home: string;
let output: string[];
let refreshes: number;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-announce-notice-"));
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
  for (const name of [
    "NO_COLOR",
    "CI",
    "CONTINUOUS_INTEGRATION",
    "CMU_NO_ANNOUNCEMENTS",
  ]) {
    vi.stubEnv(name, undefined);
  }
  process.stderr.isTTY = true;
  output = [];
  refreshes = 0;
  vi.spyOn(console, "error").mockImplementation((line: unknown) => {
    output.push(`notice: ${String(line)}`);
  });
});

afterEach(() => {
  process.stderr.isTTY = realStderrTTY;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fs.rmSync(home, { recursive: true, force: true });
});

interface RunOptions {
  signer?: string | null;
  startRefresh?: () => void;
}

/** A root program shaped like src/index.ts, one command that logs a line. */
async function cli(argv: string[], options: RunOptions = {}): Promise<void> {
  const program = new Command("cmu").exitOverride();
  program
    .command("compile")
    .option("--json")
    .action(() => {
      output.push("compiled");
    });
  registerAnnouncementNotice(program, {
    signer: options.signer === undefined ? SIGNER : options.signer,
    startRefresh:
      options.startRefresh ??
      (() => {
        refreshes += 1;
      }),
    now: () => NOW_MS,
  });
  await program.parseAsync(argv, { from: "user" });
}

describe("announcement notice", () => {
  it("prints a cached CLI announcement on stderr before the command's output", async () => {
    await writeCache(FRESH);

    await cli(["compile"]);

    expect(output).toEqual([
      "notice: \x1b[33m[maintenance]\x1b[0m RPC restart: The node restarts at 23:00.",
      "compiled",
    ]);
    expect(refreshes).toBe(0);
  });

  it.each([
    [
      "stderr is not a terminal",
      () => (process.stderr.isTTY = false),
      ["compile"],
    ],
    ["NO_COLOR is set", () => vi.stubEnv("NO_COLOR", "1"), ["compile"]],
    ["CI is set", () => vi.stubEnv("CI", "true"), ["compile"]],
    [
      "CONTINUOUS_INTEGRATION is set",
      () => vi.stubEnv("CONTINUOUS_INTEGRATION", "1"),
      ["compile"],
    ],
    ["the command prints --json", () => {}, ["compile", "--json"]],
    [
      "CMU_NO_ANNOUNCEMENTS=1",
      () => vi.stubEnv("CMU_NO_ANNOUNCEMENTS", "1"),
      ["compile"],
    ],
  ])(
    "stays silent, without a refresh, when %s",
    async (_label, arrange, argv) => {
      await writeCache({ ...FRESH, checkedAtMs: 0 });
      arrange();

      await cli(argv);

      expect(output).toEqual(["compiled"]);
      expect(refreshes).toBe(0);
      expect((await readCache())?.checkedAtMs).toBe(0);
    },
  );

  it.each([
    ["an empty NO_COLOR", "NO_COLOR", ""],
    ["CI=false", "CI", "false"],
    ["CI=0", "CI", "0"],
    ["CMU_NO_ANNOUNCEMENTS=0", "CMU_NO_ANNOUNCEMENTS", "0"],
  ])("still shows it with %s", async (_label, name, value) => {
    vi.stubEnv(name, value);
    await writeCache(FRESH);

    await cli(["compile"]);

    expect(output).toHaveLength(2);
  });

  it("does nothing in a build without an embedded signer", async () => {
    await writeCache({ ...FRESH, checkedAtMs: 0 });

    await cli(["compile"], { signer: null });

    expect(output).toEqual(["compiled"]);
    expect(refreshes).toBe(0);
  });

  it("starts a refresh and records the attempt when there is no cache", async () => {
    await cli(["compile"]);

    expect(output).toEqual(["compiled"]);
    expect(refreshes).toBe(1);
    expect(await readCache()).toEqual({
      checkedAtMs: NOW_MS,
      issuedAtMs: null,
      items: [],
    });
  });

  it("starts a refresh 6 hours after the last attempt, keeping the cached feed", async () => {
    const due = { ...FRESH, checkedAtMs: NOW_MS - 6 * HOUR_MS };
    await writeCache(due);

    await cli(["compile"]);

    expect(output).toHaveLength(2);
    expect(refreshes).toBe(1);
    expect(await readCache()).toEqual({ ...due, checkedAtMs: NOW_MS });
  });

  it("does not refresh again within 6 hours of the last attempt", async () => {
    await writeCache({ ...FRESH, checkedAtMs: NOW_MS - 6 * HOUR_MS + 1 });

    await cli(["compile"]);

    expect(refreshes).toBe(0);
  });

  it("shows nothing from a feed issued more than 24 hours ago", async () => {
    await writeCache({ ...FRESH, issuedAtMs: NOW_MS - 25 * HOUR_MS });

    await cli(["compile"]);

    expect(output).toEqual(["compiled"]);
  });

  it("treats an unreadable cache as missing", async () => {
    fs.writeFileSync(getCacheFilePath(), "{");

    await cli(["compile"]);

    expect(output).toEqual(["compiled"]);
    expect(refreshes).toBe(1);
  });

  it("never fails the command when the refresh cannot start", async () => {
    const run = cli(["compile"], {
      startRefresh: () => {
        throw new Error("spawn EACCES");
      },
    });

    await expect(run).resolves.toBeUndefined();
    expect(output).toEqual(["compiled"]);
  });

  it("never fails the command when the cache cannot be written", async () => {
    fs.mkdirSync(getCacheFilePath());

    await expect(cli(["compile"])).resolves.toBeUndefined();
    expect(output).toEqual(["compiled"]);
  });
});

describe("formatNotice", () => {
  const base = { id: "a1", title: "T", message: "M", link: null };

  it.each([
    ["info", "34"],
    ["update", "32"],
    ["maintenance", "33"],
    ["warning", "31"],
  ])("colours a %s notice with SGR %s", (type, sgr) => {
    expect(formatNotice({ ...base, type })).toBe(
      `\x1b[${sgr}m[${type}]\x1b[0m T: M`,
    );
  });

  it("appends the link", () => {
    const link = "https://docs.cointmu.net/x";
    expect(formatNotice({ ...base, type: "info", link })).toBe(
      `\x1b[34m[info]\x1b[0m T: M ${link}`,
    );
  });

  it("puts the feed's control characters out of reach of the terminal", () => {
    const item = {
      ...base,
      type: "info",
      title: "a\x1b[2Jb",
      message: "line1\nline2\r\x07\x9b",
    };
    expect(formatNotice(item)).toBe(
      "\x1b[34m[info]\x1b[0m a [2Jb: line1 line2   ",
    );
  });
});
