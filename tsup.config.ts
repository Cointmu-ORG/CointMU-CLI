import { defineConfig } from "tsup";
import { execSync } from "child_process";
import { ethers } from "ethers";
import solc from "solc";
import solcPackage from "solc/package.json" with { type: "json" };

// Stamped into the bundle so `cmu version` can identify a build. Resolved from
// git rather than a generated file that had to be committed on every release.
// A published tarball has no .git, but it is also never rebuilt from there.
let buildId = "unknown";
try {
  buildId = execSync("git rev-parse --short HEAD", { stdio: "pipe" })
    .toString()
    .trim();
} catch {
  // not a git checkout, ship "unknown"
}

// The address announcements must be signed by (issue #303), from the release
// workflow's CMU_ANNOUNCE_SIGNER variable. Unset builds have no announcements;
// a value that is set but not an address fails the build.
const announceSigner = process.env.CMU_ANNOUNCE_SIGNER ?? "";
if (announceSigner !== "" && !/^0x[0-9a-fA-F]{40}$/.test(announceSigner)) {
  throw new Error("CMU_ANNOUNCE_SIGNER is set but is not a 0x address");
}

export default defineConfig({
  // announcementRefresh is started as its own process by the notice.
  entry: ["src/index.ts", "src/announcementRefresh.ts"],
  format: ["cjs"],
  outDir: "dist",
  target: "node22",
  minify: true,
  splitting: false,
  sourcemap: false,
  clean: true,
  shims: true,
  define: {
    __CMU_BUILD_ID__: JSON.stringify(buildId),
    // So `cmu version` need not load either at runtime; see commands/version.ts.
    __CMU_SOLC_VERSION__: JSON.stringify({
      pkg: solcPackage.version,
      full: solc.version(),
    }),
    __CMU_ETHERS_VERSION__: JSON.stringify(ethers.version),
    __CMU_ANNOUNCE_SIGNER__: JSON.stringify(announceSigner),
  },
});
