import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as os from "os";
import * as fs from "fs";
import * as path from "path";
import { findImports } from "../../src/commands/compile";
import {
  linkRepoTypescript,
  removeFixtureProject,
} from "../helpers/fixtureTypescript";

describe("findImports path containment", () => {
  let cwd: string;
  let evilDir: string;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-compile-"));
    // Sibling directory whose absolute path shares a string prefix with cwd.
    evilDir = `${cwd}-evil`;
    fs.mkdirSync(evilDir, { recursive: true });
    vi.spyOn(process, "cwd").mockReturnValue(cwd);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(cwd, { recursive: true, force: true });
    fs.rmSync(evilDir, { recursive: true, force: true });
  });

  it("resolves a file that really lives inside the cwd", () => {
    fs.writeFileSync(path.join(cwd, "Local.sol"), "// local");
    expect(findImports("Local.sol")).toEqual({ contents: "// local" });
  });

  it("rejects a sibling path that only string-prefix matches the cwd", () => {
    fs.writeFileSync(path.join(evilDir, "secret.sol"), "// secret");
    const importPath = `../${path.basename(evilDir)}/secret.sol`;
    // Old startsWith() check would have read this file; containment must not.
    expect(findImports(importPath)).toEqual({
      error: "File not found or access denied",
    });
  });

  it("resolves a valid file from node_modules", () => {
    const pkgDir = path.join(cwd, "node_modules", "@openzeppelin", "contracts");
    fs.mkdirSync(pkgDir, { recursive: true });
    fs.writeFileSync(path.join(pkgDir, "Ownable.sol"), "// ownable");
    expect(findImports("@openzeppelin/contracts/Ownable.sol")).toEqual({
      contents: "// ownable",
    });
  });

  it("rejects a '../' traversal that escapes the cwd", () => {
    fs.writeFileSync(path.join(evilDir, "escape.sol"), "// escape");
    expect(findImports("../secret.sol")).toEqual({
      error: "File not found or access denied",
    });
  });
});

// The config file is require()d from the cwd, i.e. arbitrary code execution
// from the project directory. It must not run before the user has confirmed.
describe("runCompile trust gate", () => {
  let cwd: string;
  let marker: string;
  const realIsTTY = process.stdin.isTTY;

  beforeEach(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-trust-compile-"));
    marker = path.join(cwd, "executed.txt");
    fs.writeFileSync(
      path.join(cwd, "cmu.config.js"),
      `require("fs").writeFileSync(${JSON.stringify(marker)}, "x");\n` +
        `module.exports = {};`,
    );
    vi.spyOn(process, "cwd").mockReturnValue(cwd);
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(process, "exit").mockImplementation(((code?: number) => {
      throw new Error(`exit:${code}`);
    }) as never);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
    fs.rmSync(cwd, { recursive: true, force: true });
    process.stdin.isTTY = realIsTTY;
  });

  it("blocks in a non-TTY session and never loads the config", async () => {
    process.stdin.isTTY = false;
    const { runCompile } = await import("../../src/commands/compile");

    // runCompile reports by throwing; the command handler turns that into the
    // "compile failed" banner and the exit code.
    await expect(runCompile()).rejects.toThrow(/non-interactive session/);
    await expect(runCompile()).rejects.toThrow(/--yes/);

    expect(fs.existsSync(marker)).toBe(false);
  });

  it("proceeds past the gate with --yes, without prompting", async () => {
    process.stdin.isTTY = false;
    const prompt = vi.fn();
    vi.doMock("inquirer", () => ({ default: { prompt } }));
    const { runCompile } = await import("../../src/commands/compile");

    // No contracts/ dir, so this is the first failure *after* the gate.
    await expect(runCompile({ yes: true })).rejects.toThrow(
      /contracts\/ directory not found/,
    );

    expect(prompt).not.toHaveBeenCalled();
    expect(fs.existsSync(marker)).toBe(true);
  });
});

// Both `cmu compile` and `cmu deploy` register ts-node to require() a
// cmu.config.ts. They used to do it two different ways, and compile's swallowed
// the failure behind a warning, so a broken registration silently downgraded to
// default compiler settings instead of reporting anything. Both go through
// loadProjectConfig() now; this pins compile's half.

describe("runCompile config loading", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-compile-cfg-"));
    fs.mkdirSync(path.join(tmpDir, "contracts"));
    fs.writeFileSync(
      path.join(tmpDir, "contracts", "Tiny.sol"),
      "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\ncontract Tiny {}\n",
    );
    linkRepoTypescript(tmpDir);
    vi.spyOn(process, "cwd").mockReturnValue(tmpDir);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    removeFixtureProject(tmpDir);
  });

  it("loads a real cmu.config.ts instead of warning and falling back", async () => {
    fs.writeFileSync(
      path.join(tmpDir, "cmu.config.ts"),
      `export default { compiler: { settings: { optimizer: { enabled: true, runs: 999 } } } };`,
    );
    vi.spyOn(console, "log").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const { runCompile } = await import("../../src/commands/compile");
    await runCompile({ yes: true });

    expect(warn).not.toHaveBeenCalledWith(
      expect.stringContaining("could not load"),
    );
    expect(fs.existsSync(path.join(tmpDir, "artifacts", "Tiny.json"))).toBe(
      true,
    );
  });
});

// solc reports warnings and errors in one list. Every entry is printed, but
// only an entry of severity "error" may stop the build.
describe("runCompile diagnostics", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-compile-diag-"));
    fs.mkdirSync(path.join(tmpDir, "contracts"));
    vi.spyOn(process, "cwd").mockReturnValue(tmpDir);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function writeContract(source: string): void {
    fs.writeFileSync(path.join(tmpDir, "contracts", "C.sol"), source);
  }

  it("prints a warning and still writes the artifact", async () => {
    // No SPDX line: a warning, not an error.
    writeContract("pragma solidity ^0.8.20;\ncontract C {}\n");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const { runCompile } = await import("../../src/commands/compile");
    await runCompile();

    expect(error.mock.calls.flat().join("\n")).toMatch(/SPDX/);
    expect(fs.existsSync(path.join(tmpDir, "artifacts", "C.json"))).toBe(true);
  });

  it("prints an error and aborts before writing anything", async () => {
    writeContract(
      "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\n" +
        "contract C { function f() public { undeclared = 1; } }\n",
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const { runCompile } = await import("../../src/commands/compile");
    await expect(runCompile()).rejects.toThrow(/compilation aborted/);

    expect(error.mock.calls.flat().join("\n")).toMatch(/Undeclared identifier/);
    expect(fs.existsSync(path.join(tmpDir, "artifacts"))).toBe(false);
  });
});

// getDeployed checks on-chain code against the runtime bytecode, masking the
// slots the constructor fills in, so both have to be in the artifact.
describe("runCompile artifact shape", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-compile-shape-"));
    fs.mkdirSync(path.join(tmpDir, "contracts"));
    vi.spyOn(process, "cwd").mockReturnValue(tmpDir);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("writes the runtime bytecode and the immutable ranges", async () => {
    fs.writeFileSync(
      path.join(tmpDir, "contracts", "Imm.sol"),
      "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\n" +
        "contract Imm { uint256 public immutable x; constructor(uint256 v) { x = v; } }\n",
    );

    const { runCompile } = await import("../../src/commands/compile");
    await runCompile();

    const artifact = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "artifacts", "Imm.json"), "utf8"),
    );
    expect(artifact.evm.bytecode.object).toMatch(/^[0-9a-f]+$/);
    expect(artifact.evm.deployedBytecode.object).toMatch(/^[0-9a-f]+$/);
    const ranges = Object.values(
      artifact.evm.deployedBytecode.immutableReferences,
    ).flat() as { start: number; length: number }[];
    expect(ranges.length).toBeGreaterThan(0);
    for (const { start, length } of ranges) {
      expect(length).toBe(32);
      // Left zero for the constructor to fill: what codeMatchesArtifact masks.
      expect(
        artifact.evm.deployedBytecode.object.slice(
          start * 2,
          (start + length) * 2,
        ),
      ).toBe("0".repeat(64));
    }
  });
});

// Issue #285: contracts/ was read flat, so contracts in subfolders were skipped
// and relative imports into them did not resolve.
describe("runCompile subfolders", () => {
  let tmpDir: string;
  const header = "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\n";

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-compile-nested-"));
    fs.mkdirSync(path.join(tmpDir, "contracts", "utils"), { recursive: true });
    vi.spyOn(process, "cwd").mockReturnValue(tmpDir);
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function writeContract(relPath: string, body: string): void {
    fs.writeFileSync(path.join(tmpDir, "contracts", relPath), header + body);
  }

  function artifactExists(name: string): boolean {
    return fs.existsSync(path.join(tmpDir, "artifacts", `${name}.json`));
  }

  it("compiles a contract that lives in a subfolder", async () => {
    writeContract("Token.sol", "contract Token {}\n");
    writeContract("utils/Nft.sol", "contract Nft {}\n");

    const { runCompile } = await import("../../src/commands/compile");
    await runCompile();

    expect(artifactExists("Token")).toBe(true);
    expect(artifactExists("Nft")).toBe(true);
  });

  it("resolves a relative import into a subfolder", async () => {
    writeContract(
      "Token.sol",
      'import "./utils/Lib.sol";\ncontract Token { function f() public pure returns (uint256) { return Lib.one(); } }\n',
    );
    writeContract(
      "utils/Lib.sol",
      "library Lib { function one() internal pure returns (uint256) { return 1; } }\n",
    );

    const { runCompile } = await import("../../src/commands/compile");
    await expect(runCompile()).resolves.toBeUndefined();

    expect(artifactExists("Token")).toBe(true);
    expect(artifactExists("Lib")).toBe(true);
  });

  // On Windows readdir returns "utils\Lib.sol"; the source must still be keyed
  // "utils/Lib.sol" for the import to resolve. Simulated here on every OS.
  describe("with Windows path separators", () => {
    beforeEach(() => {
      vi.resetModules();
      vi.doMock("path", async (importOriginal) => ({
        ...(await importOriginal<typeof import("path")>()),
        sep: "\\",
      }));
      vi.doMock("fs/promises", async (importOriginal) => {
        const real = await importOriginal<typeof import("fs/promises")>();
        const readdir = async (dir: string, options: object) =>
          (await real.readdir(dir, options)).map((f) =>
            String(f).replaceAll("/", "\\"),
          );
        return { ...real, readdir };
      });
    });

    afterEach(() => {
      vi.doUnmock("path");
      vi.doUnmock("fs/promises");
      vi.resetModules();
    });

    it("keys a nested source with / so its import resolves", async () => {
      writeContract(
        "Token.sol",
        'import "./utils/Lib.sol";\ncontract Token {}\n',
      );
      writeContract("utils/Lib.sol", "library Lib {}\n");

      const { runCompile } = await import("../../src/commands/compile");
      await expect(runCompile()).resolves.toBeUndefined();

      expect(artifactExists("Lib")).toBe(true);
    });
  });
});

// Issue #286: artifacts are keyed by contract name alone, so a second contract
// of the same name silently overwrote the first one's ABI and bytecode.
describe("runCompile duplicate contract names", () => {
  let tmpDir: string;
  const header = "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\n";

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-compile-dup-"));
    fs.mkdirSync(path.join(tmpDir, "contracts"));
    vi.spyOn(process, "cwd").mockReturnValue(tmpDir);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("fails, names both files, and writes no artifact", async () => {
    fs.writeFileSync(
      path.join(tmpDir, "contracts", "A.sol"),
      `${header}contract Vault { uint256 public a = 1; }\n`,
    );
    fs.writeFileSync(
      path.join(tmpDir, "contracts", "B.sol"),
      `${header}contract Vault { uint256 public b = 2; }\n`,
    );

    const { runCompile } = await import("../../src/commands/compile");
    const result = runCompile();

    await expect(result).rejects.toThrow(/contract 'Vault' is defined in both/);
    await expect(result).rejects.toThrow(/A\.sol/);
    await expect(result).rejects.toThrow(/B\.sol/);
    await expect(result).rejects.toThrow(/rename one of them/);
    await expect(result).rejects.not.toThrow(/imported package/);
    expect(fs.existsSync(path.join(tmpDir, "artifacts"))).toBe(false);
  });

  function write(relPath: string, body: string): void {
    fs.mkdirSync(path.dirname(path.join(tmpDir, relPath)), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, relPath), header + body);
  }

  // Hardhat-style root import: solc loads contracts/Base.sol a second time under
  // that name. Same file, so it compiles as before this check: the later copy
  // of the artifact overwrites the earlier one. solc orders its output by
  // source name, so "token/Base.sol" puts the "contracts/" copy first.
  it.each(["Base.sol", "token/Base.sol"])(
    'still compiles a project that imports "contracts/%s"',
    async (baseFile) => {
      write(`contracts/${baseFile}`, "contract Base {}\n");
      write(
        "contracts/Child.sol",
        `import "contracts/${baseFile}";\ncontract Child is Base {}\n`,
      );

      const { runCompile } = await import("../../src/commands/compile");
      await expect(runCompile()).resolves.toBeUndefined();

      expect(fs.existsSync(path.join(tmpDir, "artifacts", "Base.json"))).toBe(
        true,
      );
      expect(fs.existsSync(path.join(tmpDir, "artifacts", "Child.json"))).toBe(
        true,
      );
    },
  );

  it("fails on a project contract named like one from an imported package", async () => {
    write(
      "node_modules/@openzeppelin/contracts/access/Ownable.sol",
      "contract Ownable {}\n",
    );
    write("contracts/Ownable.sol", "contract Ownable {}\n");
    write(
      "contracts/App.sol",
      'import "@openzeppelin/contracts/access/Ownable.sol";\ncontract App {}\n',
    );

    const { runCompile } = await import("../../src/commands/compile");
    const result = runCompile();

    await expect(result).rejects.toThrow(
      /contract 'Ownable' is defined in both/,
    );
    await expect(result).rejects.toThrow(
      /@openzeppelin\/contracts\/access\/Ownable\.sol is not in contracts\/: it comes from an imported package \(e\.g\. OpenZeppelin\)/,
    );
    expect(fs.existsSync(path.join(tmpDir, "artifacts"))).toBe(false);
  });

  // "contracts/Base.sol" is only the same file as "Base.sol" when solc loaded it
  // through findImports. Here it is a real second file, contracts/contracts/.
  it("fails when contracts/contracts/Base.sol is a second file", async () => {
    write("contracts/Base.sol", "contract Base {}\n");
    write("contracts/contracts/Base.sol", "contract Base { uint256 x; }\n");

    const { runCompile } = await import("../../src/commands/compile");
    await expect(runCompile()).rejects.toThrow(
      /contract 'Base' is defined in both/,
    );
    expect(fs.existsSync(path.join(tmpDir, "artifacts"))).toBe(false);
  });

  // With no contracts/Base.sol, "contracts/Base.sol" falls through to
  // node_modules/ and "Base.sol" to the project root: two different files.
  it("fails when the two names resolve outside contracts/", async () => {
    write("Base.sol", "contract Base {}\n");
    write("node_modules/contracts/Base.sol", "contract Base { uint256 x; }\n");
    write("contracts/App.sol", 'import "Base.sol";\ncontract App {}\n');
    write(
      "contracts/Other.sol",
      'import "contracts/Base.sol";\ncontract Other {}\n',
    );

    const { runCompile } = await import("../../src/commands/compile");
    await expect(runCompile()).rejects.toThrow(
      /contract 'Base' is defined in both/,
    );
    expect(fs.existsSync(path.join(tmpDir, "artifacts"))).toBe(false);
  });
});

// Issue #283: git keeps symlinks, so a cloned project could ship artifacts/
// (or one artifact file) as a link and have compile overwrite files elsewhere,
// with no prompt when the project has no cmu.config.
describe("runCompile output through symlinks", () => {
  let tmpDir: string;
  let outsideDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-compile-link-"));
    outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "cmu-compile-out-"));
    fs.mkdirSync(path.join(tmpDir, "contracts"));
    fs.writeFileSync(
      path.join(tmpDir, "contracts", "Settings.sol"),
      "// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\ncontract settings {}\n",
    );
    vi.spyOn(process, "cwd").mockReturnValue(tmpDir);
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(outsideDir, { recursive: true, force: true });
  });

  it("refuses when artifacts/ is a link, and writes nothing through it", async () => {
    // A junction needs no privilege on Windows; elsewhere the type is ignored.
    fs.symlinkSync(outsideDir, path.join(tmpDir, "artifacts"), "junction");
    const { runCompile } = await import("../../src/commands/compile");

    await expect(runCompile()).rejects.toThrow(/symbolic link/);
    expect(fs.readdirSync(outsideDir)).toEqual([]);
  });

  // File symlinks need a privilege on Windows that CI does not have.
  it.skipIf(process.platform === "win32")(
    "refuses when one artifact file is a link, and leaves its target alone",
    async () => {
      const target = path.join(outsideDir, "settings.json");
      fs.writeFileSync(target, "keep me");
      fs.mkdirSync(path.join(tmpDir, "artifacts"));
      fs.symlinkSync(target, path.join(tmpDir, "artifacts", "settings.json"));
      const { runCompile } = await import("../../src/commands/compile");

      await expect(runCompile()).rejects.toThrow(/symbolic link/);
      expect(fs.readFileSync(target, "utf8")).toBe("keep me");
    },
  );
});
