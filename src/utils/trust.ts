import * as fs from "fs";
import { createRequire } from "module";
import * as path from "path";

export const TS_CONFIG_FILE = "cmu.config.ts";
export const JS_CONFIG_FILE = "cmu.config.js";

/** "Option 'moduleResolution=node10' is deprecated", new in TypeScript 6. */
const TS6_NODE10_DEPRECATION = 5107;

/** TypeScript 7 ships no JavaScript compiler API, so ts-node cannot use it. */
const MAX_TS_MAJOR = 6;
const TS_INSTALL_HINT =
  "\x1b[2mhint:\x1b[0m run `npm install --save-dev typescript@6` in the project.";

/**
 * The version of the TypeScript a cmu.config.ts would be compiled with,
 * resolved from the config's own directory the way ts-node resolves it.
 *
 * @param {string} configPath - Absolute path to cmu.config.ts.
 * @returns {string | null} The version, or null when none is installed.
 */
function projectTypescriptVersion(configPath: string): string | null {
  try {
    const pkg = createRequire(configPath)("typescript/package.json") as {
      version: string;
    };
    return pkg.version;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "MODULE_NOT_FOUND") {
      return null;
    }
    throw error;
  }
}

/**
 * Fails with a fix-it message when the project's TypeScript cannot load a
 * cmu.config.ts, instead of whatever ts-node would throw.
 *
 * @param {string} configPath - Absolute path to cmu.config.ts.
 * @throws {Error} When TypeScript is missing or newer than MAX_TS_MAJOR.
 */
function assertUsableTypescript(configPath: string): void {
  const version = projectTypescriptVersion(configPath);
  if (version === null) {
    throw new Error(
      `${TS_CONFIG_FILE} needs TypeScript, but no TypeScript was found in the project.\n` +
        `${TS_INSTALL_HINT} Or rename it to ${JS_CONFIG_FILE}.`,
    );
  }
  if (Number.parseInt(version, 10) > MAX_TS_MAJOR) {
    throw new Error(
      `${TS_CONFIG_FILE} cannot be loaded with TypeScript ${version}: TypeScript 7 and later have no JavaScript compiler API for ts-node.\n` +
        TS_INSTALL_HINT,
    );
  }
}

/**
 * Locates the project's cmu.config file, preferring the TypeScript variant.
 * This file is `require()`d from the current working directory, so it is
 * arbitrary code and must be covered by confirmProjectTrust().
 *
 * @param {string} [cwd] - Directory to look in. Defaults to process.cwd().
 * @returns {string | null} Absolute path to the config file, or null.
 */
export function findProjectConfig(cwd: string = process.cwd()): string | null {
  const tsPath = path.resolve(cwd, TS_CONFIG_FILE);
  if (fs.existsSync(tsPath)) return tsPath;
  const jsPath = path.resolve(cwd, JS_CONFIG_FILE);
  return fs.existsSync(jsPath) ? jsPath : null;
}

/**
 * require()s a config found by findProjectConfig(), registering ts-node first
 * when it is TypeScript. This runs project code: confirmProjectTrust() must
 * have been passed the same path before this is called.
 *
 * `compiler` is the bare package name "typescript" on purpose. ts-node
 * resolves that with its own project-local resolver, relative to the project
 * being loaded, which is where TypeScript actually lives - this CLI does not
 * depend on typescript at runtime, so resolving it relative to the CLI's own
 * install would find nothing in a global install.
 *
 * An earlier version passed "typescript@5", which is an npm install spec that
 * require() cannot resolve, and every TypeScript project failed to load
 * (64b2875). Keep this in one place so that fix cannot drift back out of one
 * of the call sites.
 *
 * @param {string} configPath - Absolute path to cmu.config.ts or cmu.config.js.
 * @returns {Promise<any>} The config's default export, or the module itself.
 */
export async function loadProjectConfig(configPath: string): Promise<any> {
  if (configPath.endsWith(".ts")) {
    assertUsableTypescript(configPath);
    const tsNode = await import("ts-node");
    tsNode.register({
      transpileOnly: true,
      compiler: "typescript",
      compilerOptions: { module: "CommonJS" },
      // TS 6 turns ts-node's implied moduleResolution=node10 into error TS5107;
      // "ignoreDeprecations": "6.0" would instead be rejected by TS 5.
      ignoreDiagnostics: [TS6_NODE10_DEPRECATION],
    });
  }
  const mod = require(configPath);
  return mod?.default ?? mod;
}

/**
 * Which consequence sentence the prompt prints.
 *
 * - "default" - `deploy`, `console`: a key decrypted from the session, injected
 *   for deploy scripts.
 * - "readOnly" - `compile`, `explorer`, `console --no-signer`: the config is
 *   read, nothing is signed.
 * - "test" - `test`: the suite gets the full environment and a devnet key.
 * - "audit" - `audit`: the files pick what npm and solhint run; nothing signs.
 */
export type TrustVariant = "default" | "readOnly" | "test" | "audit";

const CONSEQUENCE: Record<TrustVariant, string> = {
  default:
    "\n    They run with your full environment, including the PRIVATE_KEY decrypted from\n" +
    "    your session and injected for deploy scripts, and can do anything your user\n" +
    "    account can. This is the same trust model as Hardhat, Foundry and Truffle;\n" +
    "    see the 'Trust Model' section of the README.\n",
  readOnly:
    "\n    They are require()d as code to read this project's configuration, run with\n" +
    "    your full environment, and can do anything your user account can. This\n" +
    "    command does not sign anything and does not unlock your session. This is the\n" +
    "    same trust model as Hardhat, Foundry and Truffle; see the 'Trust Model'\n" +
    "    section of the README.\n",
  test:
    "\n    They run with your full environment, including anything set in .env or your\n" +
    "    shell, and can do anything your user account can. The test files also get a\n" +
    "    PRIVATE_KEY for a devnet account derived from the devnet mnemonic. This is\n" +
    "    the same trust model as Hardhat, Foundry and Truffle; see the 'Trust Model'\n" +
    "    section of the README.\n",
  audit:
    "\n    They decide what npm and solhint run: solhint, its plugins and shareable\n" +
    "    configs are loaded from this project's node_modules when present, a\n" +
    "    JavaScript config is require()d, and `--fix` installs and runs the\n" +
    "    packages this project names. That code runs with your full environment and\n" +
    "    can do anything your user account can. This command does not sign anything\n" +
    "    and does not unlock your session; see the 'Trust Model' section of the\n" +
    "    README.\n",
};

/**
 * Loads the project's .env into process.env, without overriding what the
 * shell already set. Only confirmProjectTrust() calls this, after the user
 * confirmed: a .env comes with the project, and keys such as NODE_OPTIONS or
 * npm_config_* would otherwise reach every child process this CLI starts,
 * `npm install -g` under `cmu update` included (issue #281).
 *
 * A missing .env is normal. Anything else (unreadable file, bad permissions)
 * is a real problem the user needs to see.
 */
function loadProjectEnv(): void {
  try {
    process.loadEnvFile(path.resolve(process.cwd(), ".env"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

/** Files listed by name before the rest are summarised as a count. */
const MAX_LISTED_FILES = 20;

/**
 * One confirmation per CLI process. `cmu deploy` and `cmu test` gate up front
 * and then call runCompile(), which gates again; without this the user would
 * be asked twice about the same project.
 *
 * A boolean is only sound because the first gate lists a superset of what any
 * later gate in the same process would: the up-front gate must come before
 * runCompile(), or compile's config-only gate sets this and the one that lists
 * deploy/ or test/ is silently skipped.
 */
let confirmed = false;

/**
 * Shows every project file that is about to be executed as code and requires
 * explicit confirmation before it runs.
 *
 * Deploy scripts receive the decrypted PRIVATE_KEY through the environment, and
 * cmu.config.ts is `require()`d from the cwd, so both are arbitrary code
 * execution from the project directory. That is by design (the same trust model
 * as Hardhat/Foundry/Truffle), but it should never happen silently.
 *
 * Each caller gets the consequence sentence that is true for it. `deploy` and
 * `console` decrypt a key from the session; `compile`, `explorer` and
 * `console --no-signer` only read the config and sign nothing; `test` hands its
 * suite the full environment and a devnet key. A gate that overstates its stakes on the quiet commands is a
 * gate people learn to dismiss on `cmu deploy`, where the warning is literally
 * true, and one that understates them on `cmu test` is worse (issue #183).
 *
 * In a non-interactive session there is no one to answer the prompt, so this
 * throws instead of auto-continuing: silently bypassing the gate wherever
 * stdin is not a TTY would make the confirmation meaningless in exactly the
 * environments (CI, scripts) where a hostile project is least likely to be
 * noticed.
 *
 * Passing the gate also loads the project's .env (loadProjectEnv()). A
 * command that never reaches it - nothing to confirm, or no gate at all, like
 * `cmu update` - never reads .env.
 *
 * @param {(string | null)[]} targets - Absolute paths of the files that will
 *   execute. A null - findProjectConfig() finding no config - is skipped, so
 *   callers can pass its result straight in.
 * @param {object} [options]
 * @param {boolean} [options.yes] - Skip the prompt (`--yes`).
 * @param {TrustVariant} [options.variant] - Which consequence sentence to
 *   print. Defaults to "default", the strongest one: a caller that forgets to
 *   pass a variant gets the key-injection warning rather than a reassurance
 *   that may be false for it.
 * @returns {Promise<void>} Resolves when execution is authorised.
 */
export async function confirmProjectTrust(
  targets: (string | null)[],
  options: { yes?: boolean; variant?: TrustVariant } = {},
): Promise<void> {
  const files = targets.filter((target) => target !== null);
  if (confirmed || files.length === 0) return;

  console.log(
    "\n\x1b[33mwarning:\x1b[0m the following project files will be executed as code:",
  );
  for (const target of files.slice(0, MAX_LISTED_FILES)) {
    console.log(`      ${path.basename(target)}  ->  ${target}`);
  }
  if (files.length > MAX_LISTED_FILES) {
    console.log(`      ...and ${files.length - MAX_LISTED_FILES} more`);
  }
  console.log(CONSEQUENCE[options.variant ?? "default"]);

  if (options.yes) {
    console.log("    --yes: continuing without confirmation\n");
    loadProjectEnv();
    confirmed = true;
    return;
  }

  if (!process.stdin.isTTY) {
    throw new Error(
      "refusing to execute project code without confirmation in a non-interactive session.\n" +
        "\x1b[2mhint:\x1b[0m re-run with --yes if you trust the files listed above.",
    );
  }

  const inquirer = (await import("inquirer")).default;
  const { proceed } = await inquirer.prompt([
    {
      type: "confirm",
      name: "proceed",
      message: "Execute these files?",
      default: false,
    },
  ]);

  if (!proceed) {
    throw new Error("aborted: no project code was executed");
  }
  loadProjectEnv();
  confirmed = true;
}
