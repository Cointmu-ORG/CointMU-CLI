import { Wallet } from "ethers";
import { describe, expect, it } from "vitest";
import {
  FeedRejectedError,
  verifyFeed,
} from "../../../src/utils/announcements/feedSignature";

const NOW_MS = Date.parse("2026-12-03T21:00:00+07:00");
// Fixed test keys, never used anywhere else.
const ADMIN = new Wallet(
  "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
);
const STRANGER = new Wallet(
  "0xfedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210",
);
const ITEM = { id: "a1", type: "info" };

function payload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: 1,
    issuedAt: "2026-12-03T20:30:00+07:00",
    items: [ITEM],
    ...overrides,
  });
}

/** The bot's response: the exact signed string, its signature and signer. */
async function served(text: string, signer = ADMIN) {
  return {
    payload: text,
    signature: await signer.signMessage(text),
    signer: signer.address,
  };
}

function rejection(body: unknown, signer = ADMIN.address): FeedRejectedError {
  try {
    verifyFeed(body, signer, NOW_MS);
  } catch (error) {
    expect(error).toBeInstanceOf(FeedRejectedError);
    return error as FeedRejectedError;
  }
  expect.fail("the feed was accepted");
}

describe("verifyFeed", () => {
  it("returns the raw items and issuedAt of a feed signed by the embedded signer", async () => {
    expect(verifyFeed(await served(payload()), ADMIN.address, NOW_MS)).toEqual({
      issuedAtMs: Date.parse("2026-12-03T20:30:00+07:00"),
      items: [ITEM],
    });
  });

  it("compares the signer address case-insensitively", async () => {
    const body = await served(payload());
    const verify = () => verifyFeed(body, ADMIN.address.toLowerCase(), NOW_MS);

    expect(verify).not.toThrow();
    expect(verify().items).toEqual([ITEM]);
  });

  it("ignores the response's own signer field", async () => {
    const body = {
      ...(await served(payload(), STRANGER)),
      signer: ADMIN.address,
    };
    expect(rejection(body).reason).toBe("bad_signature");
  });

  it("rejects a payload changed after signing", async () => {
    const body = await served(payload());
    expect(rejection({ ...body, payload: payload({ items: [] }) }).reason).toBe(
      "bad_signature",
    );
  });

  it("rejects a malformed signature", async () => {
    const body = { ...(await served(payload())), signature: "0x1234" };
    expect(rejection(body).reason).toBe("bad_signature");
  });

  it.each([null, "feed", { payload: payload() }, { signature: "0x" }])(
    "rejects a response without payload and signature strings (%j)",
    (body) => {
      expect(rejection(body).reason).toBe("bad_envelope");
    },
  );

  it.each([
    ["not JSON", "{"],
    ["another feed version", payload({ version: 2 })],
    ["no issuedAt", payload({ issuedAt: undefined })],
    ["items that are not a list", payload({ items: {} })],
  ])("rejects a signed payload with %s", async (_label, text) => {
    expect(rejection(await served(text)).reason).toBe("bad_payload");
  });

  it("rejects a feed issued more than 24 hours ago, as a possible replay", async () => {
    const text = payload({ issuedAt: "2026-12-02T20:59:59+07:00" });
    expect(rejection(await served(text)).reason).toBe("stale");
  });

  it("rejects a feed issued more than 10 minutes ahead of this clock", async () => {
    const text = payload({ issuedAt: "2026-12-03T21:10:01+07:00" });
    expect(rejection(await served(text)).reason).toBe("stale");
  });
});
