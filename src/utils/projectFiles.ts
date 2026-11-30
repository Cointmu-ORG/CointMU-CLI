import { existsSync, readFileSync } from "fs";
import * as path from "path";

/**
 * The files from `names` that exist in `cwd`, as absolute paths, in the order
 * given. Used to list tool configs that decide what code a command runs.
 *
 * @param {readonly string[]} names - File names relative to `cwd`.
 * @param {string} [cwd] - Directory to look in. Defaults to process.cwd().
 * @returns {string[]} Absolute paths of the files that exist.
 */
export function findExistingFiles(
  names: readonly string[],
  cwd: string = process.cwd(),
): string[] {
  return names
    .map((name) => path.resolve(cwd, name))
    .filter((file) => existsSync(file));
}

/**
 * The project's package.json when it has a top-level `key`, the way mocha
 * (`mocha`) and solhint (`solhint`) read their config from it.
 *
 * A package.json that does not parse is returned too: listing one file too
 * many in a trust prompt is cheaper than missing the one that configures the
 * tool.
 *
 * @param {string} key - Top-level key the tool reads.
 * @param {string} [cwd] - Directory to look in. Defaults to process.cwd().
 * @returns {string | null} Absolute path to package.json, or null.
 */
export function findPackageJsonWithKey(
  key: string,
  cwd: string = process.cwd(),
): string | null {
  const file = path.resolve(cwd, "package.json");
  if (!existsSync(file)) return null;
  let pkg: unknown;
  try {
    pkg = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return file;
  }
  return typeof pkg === "object" && pkg !== null && key in pkg ? file : null;
}
