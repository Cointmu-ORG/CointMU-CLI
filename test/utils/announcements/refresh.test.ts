import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Wallet } from "ethers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readCache, writeCache } from "../../../src/utils/announcements/cache";
import { FeedRejectedError } from "../../../src/utils/announcements/feedSignature";
import { refreshAnnouncements } from "../../../src/utils/announcements/refresh";
import { embeddedSigner } from "../../../src/utils/announcements/source";

const NOW_MS = Date.parse("2026-12-03T21:00:00+07:00");
const ISSUED_AT = "2026-12-03T20:30:00+07:00";
// Fixed test keys, never used anywhere else.
const ADMIN = new Wallet(
  "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
);
const STRANGER = new Wallet(
  "0xfedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
);
const ITEM = { id: "a1", type: "info" };
const EARLIER = { checkedAtMs: 1, issuedAtMs: 1, items: [{ id: "old" }] };

let home: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-announce-refresh-"));
  vi.stubEnv("HOME", home);
  vi.stubEnv("USERPROFILE", home);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(home, { recursive: true, force: true });
});

async function feedSignedBy(signer: Wallet) {
  const payload = JSON.stringify({
    version: 1,
    issuedAt: ISSUED_AT,
    items: [ITEM],
  });
  return { payload, signature: await signer.signMessage(payload) };
}

function refresh(fetchFeed: () => Promise<unknown>) {
  return refreshAnnouncements({
    signer: ADMIN.address,
    fetchFeed,
    now: () => NOW_MS,
  });
}

describe("refreshAnnouncements", () => {
  it("caches the verified items with the feed's issuedAt", async () => {
    const body = await feedSignedBy(ADMIN);
    await refresh(async () => body);

    expect(await readCache()).toEqual({
      checkedAtMs: NOW_MS,
      issuedAtMs: Date.parse(ISSUED_AT),
      items: [ITEM],
    });
  });

  it("keeps the earlier cache when the fetch fails", async () => {
    await writeCache(EARLIER);

    await expect(
      refresh(async () => {
        throw new Error("ECONNREFUSED");
      }),
    ).rejects.toThrow("ECONNREFUSED");
    expect(await readCache()).toEqual(EARLIER);
  });

  it("keeps the earlier cache when the feed is signed by another key", async () => {
    await writeCache(EARLIER);
    const body = await feedSignedBy(STRANGER);

    await expect(refresh(async () => body)).rejects.toBeInstanceOf(
      FeedRejectedError,
    );
    expect(await readCache()).toEqual(EARLIER);
  });
});

describe("embeddedSigner", () => {
  it("returns an address set at build time", () => {
    expect(embeddedSigner(ADMIN.address)).toBe(ADMIN.address);
  });

  it.each([
    ["unset", undefined],
    ["empty", ""],
    ["too short", "0x1234"],
    ["not hex", `0x${"g".repeat(40)}`],
    ["padded", ` ${ADMIN.address}`],
  ])("is null when the build value is %s", (_label, value) => {
    expect(embeddedSigner(value)).toBeNull();
  });
});
