import { lstat } from "fs/promises";

/**
 * Refuses to write through a symbolic link (or a Windows junction, which
 * lstat also reports as one).
 *
 * Git keeps symlinks, so a cloned project can ship artifacts/ or
 * deployments/ - or a single artifact file - as a link to anywhere the user
 * can write, and every write through it would land there (issue #283).
 *
 * @param {string} target - Absolute path about to be written to or into.
 * @returns {Promise<void>} Resolves when the path is missing or not a link.
 * @throws {Error} When the path is a link, or cannot be inspected.
 */
export async function refuseSymlink(target: string): Promise<void> {
  let isLink: boolean;
  try {
    isLink = (await lstat(target)).isSymbolicLink();
  } catch (error) {
    // Not there yet: the caller creates it as a real file or directory.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  if (isLink) {
    throw new Error(
      `refusing to write through ${target}: it is a symbolic link.\n` +
        "\x1b[2mhint:\x1b[0m it may point outside the project; delete the link and run the command again.",
    );
  }
}
