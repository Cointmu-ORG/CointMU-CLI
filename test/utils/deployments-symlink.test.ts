import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { writeRecord } from "../../src/utils/deployments/records";

const RECORD = {
  format: 1,
  contract: "Token",
  network: "local",
  chainId: 1912,
  address: `0x${"1".repeat(40)}`,
  deployer: `0x${"2".repeat(40)}`,
  txHash: `0x${"3".repeat(64)}`,
  blockNumber: 1,
  timestamp: new Date(0).toISOString(),
  codeHash: `0x${"4".repeat(64)}`,
};

// Issue #283: deployments/ and deployments/<network>/ come with a cloned
// project, so either can be a link to somewhere outside it.
describe("writeRecord through symlinks", () => {
  let tmpDir: string;
  let outsideDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-records-link-"));
    outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-records-out-"));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(outsideDir, { recursive: true, force: true });
  });

  it("refuses when deployments/ is a link", async () => {
    fs.symlinkSync(outsideDir, path.join(tmpDir, "deployments"), "junction");
    const dir = path.join(tmpDir, "deployments", "local");

    await expect(writeRecord(dir, RECORD)).rejects.toThrow(/symbolic link/);
    expect(fs.readdirSync(outsideDir)).toEqual([]);
  });

  it("refuses when deployments/<network>/ is a link", async () => {
    fs.mkdirSync(path.join(tmpDir, "deployments"));
    const dir = path.join(tmpDir, "deployments", "local");
    fs.symlinkSync(outsideDir, dir, "junction");

    await expect(writeRecord(dir, RECORD)).rejects.toThrow(/symbolic link/);
    expect(fs.readdirSync(outsideDir)).toEqual([]);
  });

  it("still writes into real directories", async () => {
    const dir = path.join(tmpDir, "deployments", "local");

    const file = await writeRecord(dir, RECORD);

    expect(JSON.parse(fs.readFileSync(file, "utf8")).contract).toBe("Token");
  });
});
