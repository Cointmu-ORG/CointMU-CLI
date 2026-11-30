import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

// A .env is a project file: a cloned repository decides what is in it, and
// NODE_OPTIONS / npm_config_* reach every child process the CLI starts. It
// may only be read once the user trusted the project (issue #281).
const PROBE_KEY = "CMU_TRUST_ENV_PROBE";
const CONFIG = "/tmp/project/cmu.config.ts";

describe("project .env and the trust gate", () => {
  let projectDir: string;
  let prompt: ReturnType<typeof vi.fn>;
  const realIsTTY = process.stdin.isTTY;

  beforeEach(() => {
    projectDir = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-trust-env-"));
    fs.writeFileSync(
      path.join(projectDir, ".env"),
      `${PROBE_KEY}=from-dotenv\n`,
    );
    vi.spyOn(process, "cwd").mockReturnValue(projectDir);
    vi.spyOn(console, "log").mockImplementation(() => {});
    prompt = vi.fn();
    vi.doMock("inquirer", () => ({ default: { prompt } }));
    vi.resetModules();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock("inquirer");
    vi.resetModules();
    process.stdin.isTTY = realIsTTY;
    delete process.env[PROBE_KEY];
    fs.rmSync(projectDir, { recursive: true, force: true });
  });

  it("loads .env once the user confirms", async () => {
    process.stdin.isTTY = true;
    prompt.mockResolvedValue({ proceed: true });
    const { confirmProjectTrust } = await import("../../src/utils/trust");

    await confirmProjectTrust([CONFIG]);

    expect(process.env[PROBE_KEY]).toBe("from-dotenv");
  });

  it("loads .env under --yes", async () => {
    const { confirmProjectTrust } = await import("../../src/utils/trust");

    await confirmProjectTrust([CONFIG], { yes: true });

    expect(process.env[PROBE_KEY]).toBe("from-dotenv");
  });

  it("leaves .env unread when the user declines", async () => {
    process.stdin.isTTY = true;
    prompt.mockResolvedValue({ proceed: false });
    const { confirmProjectTrust } = await import("../../src/utils/trust");

    await expect(confirmProjectTrust([CONFIG])).rejects.toThrow(/aborted/);

    expect(process.env[PROBE_KEY]).toBeUndefined();
  });

  it("leaves .env unread when there is nothing to confirm", async () => {
    const { confirmProjectTrust } = await import("../../src/utils/trust");

    await confirmProjectTrust([null], { yes: true });

    expect(process.env[PROBE_KEY]).toBeUndefined();
  });

  it("does not override a variable already set in the shell", async () => {
    process.env[PROBE_KEY] = "from-shell";
    const { confirmProjectTrust } = await import("../../src/utils/trust");

    await confirmProjectTrust([CONFIG], { yes: true });

    expect(process.env[PROBE_KEY]).toBe("from-shell");
  });

  it("treats a missing .env as normal", async () => {
    fs.rmSync(path.join(projectDir, ".env"));
    const { confirmProjectTrust } = await import("../../src/utils/trust");

    await expect(
      confirmProjectTrust([CONFIG], { yes: true }),
    ).resolves.toBeUndefined();
  });

  it("is not read by CLI startup", async () => {
    vi.doMock("../../src/commands/version", async (importOriginal) => ({
      ...(await importOriginal<object>()),
      runVersion: vi.fn().mockResolvedValue(undefined),
    }));
    const realArgv = process.argv;
    process.argv = ["node", "cmu", "--version"];
    try {
      await import("../../src/index");
    } finally {
      process.argv = realArgv;
      vi.doUnmock("../../src/commands/version");
    }

    expect(process.env[PROBE_KEY]).toBeUndefined();
  });
});
