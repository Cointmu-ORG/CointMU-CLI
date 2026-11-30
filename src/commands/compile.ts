import { existsSync, readFileSync } from "fs";
import { mkdir, readdir, readFile, writeFile } from "fs/promises";
import * as path from "path";
import { Command } from "commander";
import { fail } from "../utils/errors";
import { refuseSymlink } from "../utils/symlinkGuard";
import {
  confirmProjectTrust,
  findProjectConfig,
  loadProjectConfig,
} from "../utils/trust";

const JSON_SPACES = 2;
const DEFAULT_EVM_VERSION = "paris";

/**
 * Resolves imported Solidity files by reading their contents.
 * Required to be synchronous by the solc compiler import callback API.
 *
 * @param {string} importPath - The path of the imported Solidity file.
 * @returns {{ contents: string } | { error: string }} An object containing the file contents or an error message.
 */
export function findImports(
  importPath: string,
): { contents: string } | { error: string } {
  try {
    // True when `target` is strictly inside `root` (not root itself, not a sibling
    // whose name merely shares a string prefix, not an escape via "..").
    const isContained = (root: string, target: string): boolean => {
      const rel = path.relative(root, target);
      return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
    };

    const cwd = process.cwd();
    const localPath = path.resolve(cwd, importPath);

    // Ensure the resolved path remains within the current working directory
    if (isContained(cwd, localPath) && existsSync(localPath)) {
      return { contents: readFileSync(localPath, "utf8") };
    }

    const nodeModulesRoot = path.resolve(cwd, "node_modules");
    const nodeModulesPath = path.resolve(nodeModulesRoot, importPath);
    if (
      isContained(nodeModulesRoot, nodeModulesPath) &&
      existsSync(nodeModulesPath)
    ) {
      return { contents: readFileSync(nodeModulesPath, "utf8") };
    }

    return { error: "File not found or access denied" };
  } catch {
    return { error: "File not found" };
  }
}

const CONTRACTS_PREFIX = "contracts/";

/**
 * Whether `rooted` is a Hardhat-style import ("contracts/Base.sol") of the
 * project source `bare` ("Base.sol"): solc loaded it through findImports, which
 * reads <cwd>/contracts/Base.sol, so both are the same file.
 */
function isRootImportOf(
  rooted: string,
  bare: string,
  sources: Record<string, unknown>,
): boolean {
  return (
    rooted === `${CONTRACTS_PREFIX}${bare}` &&
    !(rooted in sources) &&
    bare in sources
  );
}

/**
 * Throws when two different source files define a contract of the same name.
 * Artifacts are keyed by contract name alone, so the second one would silently
 * overwrite the first one's ABI and bytecode (issue #286).
 *
 * @param {Record<string, Record<string, unknown>>} contracts - solc's output.contracts.
 * @param {Record<string, unknown>} sources - The project sources, keyed as given to solc.
 * @throws {Error} Naming both source files.
 */
function assertUniqueContractNames(
  contracts: Record<string, Record<string, unknown>>,
  sources: Record<string, unknown>,
): void {
  const sourceOf = new Map<string, string>();
  for (const file in contracts) {
    for (const name in contracts[file]) {
      const first = sourceOf.get(name);
      if (first === undefined) {
        sourceOf.set(name, file);
        continue;
      }
      // Same file under two names: written twice, the later copy wins, as
      // before this check existed.
      if (
        isRootImportOf(file, first, sources) ||
        isRootImportOf(first, file, sources)
      ) {
        continue;
      }
      const imported = [first, file].filter((f) => !(f in sources));
      const origin =
        imported.length === 0
          ? ""
          : `\n${imported.join(" and ")} ${imported.length === 1 ? "is" : "are"} not in contracts/: ` +
            "it comes from an imported package (e.g. OpenZeppelin), so rename the contract in contracts/.";
      throw new Error(
        `contract '${name}' is defined in both ${first} and ${file}.\n` +
          "\x1b[2mhint:\x1b[0m rename one of them; artifacts are written as artifacts/<ContractName>.json." +
          origin,
      );
    }
  }
}

/**
 * Compiles all Solidity contracts found in the contracts directory.
 * Writes the artifacts to the artifacts directory.
 * @param {object} options - CLI options.
 * @returns {Promise<void>} Resolves when compilation finishes successfully.
 */
export async function runCompile(
  options: { verbose?: boolean; yes?: boolean } = {},
): Promise<void> {
  const solc = require("solc");

  const cwd = process.cwd();
  const contractsDir = path.resolve(cwd, "contracts");
  const artifactsDir = path.resolve(cwd, "artifacts");

  let compilerSettings: Record<string, unknown> = {};
  const configPath = findProjectConfig(cwd);

  if (configPath) {
    // require()ing the config runs project code, so gate it the same way
    // `cmu deploy` gates the scripts in deploy/.
    // readOnly: compile loads the config for its compiler settings and runs
    // nothing from deploy/, so no key is ever resolved or injected.
    await confirmProjectTrust([configPath], {
      yes: options.yes,
      variant: "readOnly",
    });
    try {
      const cmuConfig = await loadProjectConfig(configPath);
      compilerSettings = cmuConfig?.compiler?.settings ?? {};
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(
        `\x1b[33mwarning:\x1b[0m could not load ${path.basename(configPath)}; using default compiler settings.\n${reason}`,
      );
    }
  }

  if (!existsSync(contractsDir)) {
    throw new Error(
      "contracts/ directory not found.\n" +
        "\x1b[2mhint:\x1b[0m run `cmu compile` from the root of your CointMU project.",
    );
  }

  // Recursive, and keyed by the path under contracts/ with "/" separators, so
  // solc resolves relative imports between them by itself (issue #285).
  const files = await readdir(contractsDir, { recursive: true });
  const solFiles = files
    .filter((f) => f.endsWith(".sol"))
    .map((f) => f.split(path.sep).join("/"));

  if (solFiles.length === 0) {
    console.log("No Solidity files found in contracts/.");
    return;
  }

  const sources: Record<string, { content: string }> = {};
  for (const file of solFiles) {
    const filePath = path.join(contractsDir, file);
    const content = await readFile(filePath, "utf8");
    sources[file] = { content };
  }

  const finalSettings: Record<string, unknown> = {
    evmVersion: DEFAULT_EVM_VERSION,
    ...compilerSettings,
    outputSelection: {
      "*": {
        // The runtime bytecode and its immutable ranges are what `getDeployed`
        // checks on-chain code against.
        "*": [
          "abi",
          "evm.bytecode.object",
          "evm.deployedBytecode.object",
          "evm.deployedBytecode.immutableReferences",
        ],
      },
    },
  };

  const input = {
    language: "Solidity",
    sources,
    settings: finalSettings,
  };

  console.log(`Compiling ${solFiles.length} Solidity file(s)...`);
  const output = JSON.parse(
    solc.compile(JSON.stringify(input), { import: findImports }),
  );

  // Warnings arrive in the same list as errors; only an error stops the build.
  const errors: { severity: string; formattedMessage: string }[] =
    output.errors ?? [];
  for (const err of errors) {
    console.error(err.formattedMessage);
  }
  if (errors.some((err) => err.severity === "error")) {
    throw new Error(
      "compilation aborted on Solidity errors.\n" +
        "\x1b[2mhint:\x1b[0m fix the errors reported above, then run `cmu compile` again.",
    );
  }

  assertUniqueContractNames(output.contracts, sources);

  const artifacts: { name: string; contract: unknown; target: string }[] = [];
  for (const file in output.contracts) {
    for (const name in output.contracts[file]) {
      const contract = output.contracts[file][name];
      const target = path.join(artifactsDir, `${name}.json`);
      artifacts.push({ name, contract, target });
    }
  }

  // Every target is checked before the first write, so a refusal leaves
  // nothing half written (issue #283).
  await refuseSymlink(artifactsDir);
  for (const { target } of artifacts) await refuseSymlink(target);

  await mkdir(artifactsDir, { recursive: true });

  for (const { name, contract, target } of artifacts) {
    await writeFile(target, `${JSON.stringify(contract, null, JSON_SPACES)}\n`);
    console.log(`Compiled ${name}`);
  }
}

export const compileCommand = new Command("compile")
  .description("Compile smart contracts into ABI and bytecode artifacts")
  .option(
    "-y, --yes",
    "Skip the confirmation prompt before executing project code",
  )
  .addHelpText(
    "after",
    "\ncmu.config.ts/js is executed as code from the project directory. Only\n" +
      "compile projects you trust; see the 'Trust Model' section of the README.",
  )
  .action((options: { yes?: boolean }, command) =>
    runCompile(options).catch(fail("compile", command.optsWithGlobals())),
  );
