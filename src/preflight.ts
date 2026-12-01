export const MIN_NODE_MAJOR = 22;
/**
 * commander 15, which is ESM-only and so needs require(esm), declares
 * >=22.12.0, and inquirer 14 declares ^22.13.0. Both load at runtime.
 */
export const MIN_NODE_MINOR = 13;

/** The last release line that still runs on Node.js 20. */
const NODE_20_RELEASE_LINE = "1.7";
/** Its commander 15 is ESM-only, and require(esm) works unflagged from 20.19. */
const NODE_20_RELEASE_LINE_MIN_NODE = "20.19";

/**
 * Checks whether a Node.js version string meets the minimum this CLI supports.
 * @param {string} version A Node version such as `process.versions.node` ("20.19.0"); a leading "v" is allowed.
 * @returns {string | null} An error message when the version is too old, otherwise null.
 */
export function checkNodeVersion(version: string): string | null {
  const [major, minor] = version.replace(/^v/, "").split(".").map(Number);

  // Every comparison with NaN or a missing minor is false, so an unparseable
  // version, or a bare major ("v22") with no minor to judge, passes rather than
  // blocking a working runtime.
  const tooOld =
    major < MIN_NODE_MAJOR ||
    (major === MIN_NODE_MAJOR && minor < MIN_NODE_MINOR);
  if (!tooOld) return null;

  return (
    `\x1b[31merror:\x1b[0m cmu requires Node.js ${MIN_NODE_MAJOR}.${MIN_NODE_MINOR} or newer, but this is Node.js ${version}.\n` +
    "\x1b[2mhint:\x1b[0m upgrade Node.js (a version manager such as nvm or fnm helps), then reinstall with `npm install -g cointmu-cli`:\n" +
    "      npm skips the local DevNet's native binary on an older Node, so an install made there cannot run `cmu test` or `cmu node start`.\n" +
    `\x1b[2mhint:\x1b[0m cointmu-cli ${NODE_20_RELEASE_LINE}.x (\`npm install -g cointmu-cli@${NODE_20_RELEASE_LINE}\`) needs Node.js ${NODE_20_RELEASE_LINE_MIN_NODE} or newer; on an older Node, upgrade to ${MIN_NODE_MAJOR}.${MIN_NODE_MINOR} or newer.`
  );
}

const problem = checkNodeVersion(process.versions.node);
if (problem) {
  console.error(problem);
  process.exit(1);
}
