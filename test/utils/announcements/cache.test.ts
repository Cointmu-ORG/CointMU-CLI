import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getCacheFilePath,
  readCache,
  writeCache,
} from "../../../src/utils/announcements/cache";

const CACHE = { checkedAtMs: 1_000, issuedAtMs: 900, items: [{ id: "a1" }] };
const OWNER_ONLY = 0o600;

let home: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-announce-cache-"));
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(home, { recursive: true, force: true });
});

describe("announcement cache", () => {
  it("lives at ~/.cmu-announcements.json, next to the other ~/.cmu-* files", () => {
    expect(getCacheFilePath()).toBe(path.join(home, ".cmu-announcements.json"));
  });

  it("reads back what was written", async () => {
    await writeCache(CACHE);
    expect(await readCache()).toEqual(CACHE);
  });

  it("keeps a feed-less claim (issuedAtMs null)", async () => {
    const claim = { checkedAtMs: 5, issuedAtMs: null, items: [] };
    await writeCache(claim);
    expect(await readCache()).toEqual(claim);
  });

  it.skipIf(process.platform === "win32")(
    "is written owner read/write only",
    async () => {
      await writeCache(CACHE);
      expect(fs.existsSync(getCacheFilePath())).toBe(true);
      expect(fs.statSync(getCacheFilePath()).mode & 0o777).toBe(OWNER_ONLY);
    },
  );

  it("is null when the file is missing", async () => {
    expect(await readCache()).toBeNull();
  });

  it.each([
    ["not JSON", "{"],
    ["a list", "[]"],
    ["no checkedAtMs", JSON.stringify({ issuedAtMs: 1, items: [] })],
    [
      "a string issuedAtMs",
      JSON.stringify({ checkedAtMs: 1, issuedAtMs: "1", items: [] }),
    ],
    [
      "items that are not a list",
      JSON.stringify({ checkedAtMs: 1, issuedAtMs: 1, items: {} }),
    ],
  ])("is null when the file holds %s", async (_label, text) => {
    fs.writeFileSync(getCacheFilePath(), text);
    expect(await readCache()).toBeNull();
  });
});
