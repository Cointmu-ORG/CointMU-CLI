import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkNodeVersion,
  MIN_NODE_MAJOR,
  MIN_NODE_MINOR,
} from "../src/preflight";

describe("checkNodeVersion", () => {
  it("rejects a Node version below the minimum with a readable message", () => {
    const message = checkNodeVersion("v18.20.4");
    expect(message).toContain(`Node.js ${MIN_NODE_MAJOR}`);
    expect(message).toContain("v18.20.4");
  });

  it("rejects Node 20, which reached end of life", () => {
    const message = checkNodeVersion("20.19.0");
    expect(message).toContain("Node.js 22.13 or newer");
    expect(message).toContain("20.19.0");
  });

  it("rejects every major below 22, not just 20", () => {
    expect(checkNodeVersion("21.7.3")).toContain("Node.js 22.13");
  });

  it("tells the user how to upgrade, and which release still runs on Node 20", () => {
    const message = checkNodeVersion("20.19.0");
    expect(message).toContain("upgrade Node.js");
    expect(message).toContain("npm install -g cointmu-cli");
    expect(message).toContain("cointmu-cli 1.7.x");
    expect(message).toContain("npm install -g cointmu-cli@1.7");
  });

  it("offers 1.7.x only for Node 20.19 or newer, where its ESM-only commander loads", () => {
    // 1.7.6 fails with ERR_REQUIRE_ESM on Node 20.12 to 20.18, so the hint must
    // not promise it to every Node 20.
    const message = checkNodeVersion("20.12.0");
    expect(message).toContain(
      "cointmu-cli 1.7.x (`npm install -g cointmu-cli@1.7`) needs Node.js 20.19 or newer; on an older Node, upgrade to 22.13 or newer.",
    );
    expect(message).not.toContain("to stay on Node.js 20,");
  });

  it("accepts the minimum supported version", () => {
    expect(
      checkNodeVersion(`v${MIN_NODE_MAJOR}.${MIN_NODE_MINOR}.0`),
    ).toBeNull();
    expect(checkNodeVersion("22.13.0")).toBeNull();
  });

  it("rejects a minor below the minimum on the oldest supported major", () => {
    // commander 15 and inquirer 14 load at runtime and need 22.12 and 22.13,
    // so the CLI would crash at startup rather than run degraded.
    const message = checkNodeVersion("v22.12.0");
    expect(message).toContain(`Node.js ${MIN_NODE_MAJOR}.${MIN_NODE_MINOR}`);
    expect(message).toContain("v22.12.0");
  });

  it("accepts a newer minor on the oldest supported major", () => {
    expect(checkNodeVersion("22.22.2")).toBeNull();
  });

  it("does not block a version string carrying only a major", () => {
    expect(checkNodeVersion("v22")).toBeNull();
  });

  it("accepts versions newer than the minimum", () => {
    expect(checkNodeVersion("24.1.0")).toBeNull();
  });

  it("does not block a runtime whose version string cannot be parsed", () => {
    expect(checkNodeVersion("not-a-version")).toBeNull();
  });
});

describe("preflight on load", () => {
  // process.versions is read-only but configurable, so it is swapped by
  // redefining it and put back the same way.
  const realVersions = Object.getOwnPropertyDescriptor(process, "versions");

  /**
   * Loads the preflight afresh as if Node reported the given version.
   *
   * @param {string} node - The version for process.versions.node.
   * @returns {Promise<{exit: unknown, error: unknown}>} The two spies.
   */
  async function loadOnNode(node: string) {
    Object.defineProperty(process, "versions", {
      ...realVersions,
      value: { ...process.versions, node },
    });
    const exit = vi
      .spyOn(process, "exit")
      .mockImplementation((() => undefined) as never);
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.resetModules();
    await import("../src/preflight");
    return { exit, error };
  }

  afterEach(() => {
    if (realVersions) Object.defineProperty(process, "versions", realVersions);
    vi.restoreAllMocks();
  });

  it("stops before any command runs on Node 20", async () => {
    const { exit, error } = await loadOnNode("20.19.0");
    expect(exit).toHaveBeenCalledWith(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining("20.19.0"));
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("Node.js 22.13 or newer"),
    );
  });

  it.each(["22.13.0", "22.22.2", "24.15.0"])(
    "lets Node %s through untouched",
    async (node) => {
      const { exit, error } = await loadOnNode(node);
      expect(exit).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    },
  );
});
