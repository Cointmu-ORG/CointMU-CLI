import { Command } from "commander";
import { fail } from "../utils/errors";
import { CommandExitError, run, startFailure } from "../utils/exec";
import {
  findExistingFiles,
  findPackageJsonWithKey,
} from "../utils/projectFiles";
import { confirmProjectTrust } from "../utils/trust";

/**
 * Project files that decide what code the audit runs (issue #284): the npm
 * config (registry, script shell) used by npm and npx, every config solhint
 * 6 searches for, and the solhint binary npx prefers over a fresh download.
 * solhint also resolves plugins and shareable configs from node_modules.
 */
const AUDIT_CODE_FILES = [
  ".npmrc",
  ".solhint.json",
  ".solhintrc",
  ".solhintrc.json",
  ".solhintrc.yaml",
  ".solhintrc.yml",
  ".solhintrc.js",
  "solhint.config.js",
  "node_modules/.bin/solhint",
] as const;

/**
 * Lists the project files that steer the audit and asks before running it.
 * `--fix` makes npm install the packages package.json names, install scripts
 * included, so package.json is listed then whatever it holds.
 *
 * @param {object} options - CLI options.
 * @returns {Promise<void>} Resolves when the audit may run.
 */
async function confirmAuditTrust(options: {
  fix?: boolean;
  yes?: boolean;
}): Promise<void> {
  const packageJson = options.fix
    ? findExistingFiles(["package.json"])
    : [findPackageJsonWithKey("solhint")];
  await confirmProjectTrust(
    [...findExistingFiles(AUDIT_CODE_FILES), ...packageJson],
    { yes: options.yes, variant: "audit" },
  );
}

/**
 * Runs the dependency and Solidity audits in turn.
 *
 * Neither tool reporting findings is a failure of the command: both are
 * downgraded to a warning so a dirty dependency tree does not mask the
 * Solidity pass that follows it. A tool that cannot start at all is: an audit
 * that never ran must not end in "Audit complete." and exit 0.
 *
 * @param {object} options - CLI options.
 * @returns {Promise<void>} Resolves when both passes have run.
 * @throws {Error} When npm or npx cannot be started, or the trust prompt is
 *   declined or cannot be shown.
 */
export async function runAudit(options: {
  fix?: boolean;
  yes?: boolean;
}): Promise<void> {
  await confirmAuditTrust(options);

  console.log("\n\x1b[1m\x1b[34m[1/2] Auditing Node.js dependencies\x1b[0m");

  const npmArgs = ["audit"];
  if (options.fix) {
    npmArgs.push("fix");
  }

  console.log(`\x1b[36m> npm ${npmArgs.join(" ")}\x1b[0m`);
  await run("npm", npmArgs).catch((error: unknown) => {
    if (!(error instanceof CommandExitError)) {
      throw startFailure("npm", error, "cmu audit");
    }
    console.warn(
      "\x1b[33mwarning:\x1b[0m npm audit reported issues in the dependency tree.",
    );
  });

  console.log("\n\x1b[1m\x1b[34m[2/2] Analysing Solidity contracts\x1b[0m");

  const solhintArgs = ["solhint", "contracts/**/*.sol"];
  if (options.fix) {
    solhintArgs.push("--fix");
  }

  console.log(`\x1b[36m> npx ${solhintArgs.join(" ")}\x1b[0m`);
  await run("npx", solhintArgs).catch((error: unknown) => {
    if (!(error instanceof CommandExitError)) {
      throw startFailure("npx", error, "cmu audit");
    }
    console.warn(
      "\x1b[33mwarning:\x1b[0m solhint reported issues in the Solidity sources.",
    );
  });

  console.log("\n\x1b[1m\x1b[32mAudit complete.\x1b[0m\n");
}

export const auditCommand = new Command("audit")
  .description("Run static security analysis on contracts and dependencies")
  .option("--fix", "Apply safe fixes automatically")
  .option(
    "-y, --yes",
    "Skip the confirmation prompt before running project-resolved tools",
  )
  .action((options: { fix?: boolean; yes?: boolean }, command) =>
    runAudit(options).catch(fail("audit", command.optsWithGlobals())),
  );
