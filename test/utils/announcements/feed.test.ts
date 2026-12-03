import { describe, expect, it } from "vitest";
import {
  isFeedFresh,
  parseFeedItem,
  selectNotices,
} from "../../../src/utils/announcements/feed";

const NOW_MS = Date.parse("2026-12-03T21:00:00+07:00");
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const VERSION = "1.8.0";

/** A feed item as the bot signs it (spec Cointmu-ORG/CointMU-Bot#22). */
function rawItem(overrides: Record<string, unknown> = {}) {
  return {
    id: "a1",
    type: "info",
    title: "Maintenance tonight",
    message: "The RPC node restarts at 23:00.",
    platforms: ["cli"],
    startAt: "2026-12-03T20:00:00+07:00",
    endAt: "2026-12-03T22:00:00+07:00",
    dismissible: true,
    ...overrides,
  };
}

function ids(rawItems: unknown[], version = VERSION, nowMs = NOW_MS) {
  return selectNotices(rawItems, { nowMs, version }).map((item) => item.id);
}

describe("parseFeedItem", () => {
  it("reads a well-formed item", () => {
    expect(
      parseFeedItem(rawItem({ link: "https://docs.cointmu.net/x" })),
    ).toEqual({
      id: "a1",
      type: "info",
      title: "Maintenance tonight",
      message: "The RPC node restarts at 23:00.",
      link: "https://docs.cointmu.net/x",
    });
  });

  it.each([
    ["an unknown type", { type: "promo" }],
    ["an empty id", { id: "" }],
    ["an empty title", { title: "" }],
    ["a non-string message", { message: 3 }],
    ["platforms that are not a list", { platforms: "cli" }],
    ["an unparseable startAt", { startAt: "tonight" }],
    ["a missing endAt", { endAt: undefined }],
    ["a minVersion that is not X.Y.Z", { minVersion: "1.8" }],
    ["a non-boolean dismissible", { dismissible: "yes" }],
    ["a non-string link", { link: 1 }],
  ])("drops an item with %s", (_label, overrides) => {
    expect(parseFeedItem(rawItem(overrides))).toBeNull();
  });

  it.each([null, "item", [rawItem()]])("drops a non-object (%j)", (raw) => {
    expect(parseFeedItem(raw)).toBeNull();
  });

  it.each([
    "http://docs.cointmu.net/x",
    "https://docs.cointmu.net.evil.example/x",
    "https://evil.example/https://docs.cointmu.net/",
    "https://user@docs.cointmu.net/x",
    "https://github.com/Cointmu-ORG/../other/x",
  ])("keeps the item but drops an unofficial link (%s)", (link) => {
    expect(parseFeedItem(rawItem({ link }))?.link).toBeNull();
  });

  it("keeps a link under the official GitHub org", () => {
    const link = "https://github.com/Cointmu-ORG/CointMU-CLI/releases";
    expect(parseFeedItem(rawItem({ link }))?.link).toBe(link);
  });
});

describe("selectNotices", () => {
  it("shows a CLI item inside its time window", () => {
    expect(ids([rawItem()])).toEqual(["a1"]);
  });

  it("hides items for other platforms only", () => {
    const items = [
      rawItem({ id: "desktop", platforms: ["desktop", "mobile"] }),
      rawItem({ id: "all", platforms: ["desktop", "mobile", "cli"] }),
    ];
    expect(ids(items)).toEqual(["all"]);
  });

  it("shows an item from its startAt up to, not including, its endAt", () => {
    const start = Date.parse("2026-12-03T20:00:00+07:00");
    const end = Date.parse("2026-12-03T22:00:00+07:00");
    expect(ids([rawItem()], VERSION, start - 1)).toEqual([]);
    expect(ids([rawItem()], VERSION, start)).toEqual(["a1"]);
    expect(ids([rawItem()], VERSION, end - 1)).toEqual(["a1"]);
    expect(ids([rawItem()], VERSION, end)).toEqual([]);
  });

  it("keeps minVersion and maxVersion inclusive", () => {
    const items = [
      rawItem({ id: "min-equal", minVersion: "1.8.0" }),
      rawItem({ id: "min-above", minVersion: "1.8.1" }),
      rawItem({ id: "min-below", minVersion: "1.7.9" }),
      rawItem({ id: "max-equal", maxVersion: "1.8.0" }),
      rawItem({ id: "max-below", maxVersion: "1.7.10" }),
      rawItem({ id: "max-above", maxVersion: "1.10.0" }),
    ];
    expect(ids(items)).toEqual([
      "min-equal",
      "min-below",
      "max-equal",
      "max-above",
    ]);
  });

  it("skips malformed items and keeps the rest, in feed order", () => {
    const items = [
      rawItem({ id: "first", type: "warning" }),
      rawItem({ id: "bad", type: "promo" }),
      rawItem({ id: "last", type: "update" }),
    ];
    expect(ids(items)).toEqual(["first", "last"]);
  });
});

describe("isFeedFresh", () => {
  it("accepts a feed up to 24 hours old", () => {
    expect(isFeedFresh(NOW_MS - 24 * HOUR_MS, NOW_MS)).toBe(true);
    expect(isFeedFresh(NOW_MS - 24 * HOUR_MS - 1, NOW_MS)).toBe(false);
  });

  it("accepts a feed issued up to 10 minutes ahead of this clock", () => {
    expect(isFeedFresh(NOW_MS + 10 * MINUTE_MS, NOW_MS)).toBe(true);
    expect(isFeedFresh(NOW_MS + 10 * MINUTE_MS + 1, NOW_MS)).toBe(false);
  });
});
