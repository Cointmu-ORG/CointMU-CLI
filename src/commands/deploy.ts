import { existsSync } from "fs";
import { readdir } from "fs/promises";
import * as path from "path";
import { Command } from "commander";
import { startRecording } from "../utils/deployments";
import { fail } from "../utils/errors";
import { run } from "../utils/exec";
import { maskUrl } from "../utils/maskUrl";
import {
  globalNetworkOption,
  resolveCommandTarget,
} from "../utils/deployTarget";
import { withDeployKey } from "../utils/network";
import { confirmProjectTrust } from "../utils/trust";
import { runCompile } from "./compile";

const NETWORK_TIMEOUT_MS = 3000;

interface DeployOptions {
  config?: boolean;
  ping?: boolean;
  network?: string;
  /** -g: the network `cmu network use` selected, from ~/.cmu-networks.json. */
  global?: boolean;
  verbose?: boolean;
  yes?: boolean;
}

/** Stands in for the deployer address when `--config` finds no key. */
const NO_KEY_LABEL = "unavailable (no key)";

/** Stands in for the chain ID of a saved network under `--config`. */
const UNCONFIGURED_CHAIN_LABEL =
  "not configured (read from the node when deploying)";

/**
 * Masks a private key for console output: the 0x plus three digits that make a
 * key recognisable, and the last four. Anything too short to keep that much
 * hidden is redacted outright.
 *
 * @param {string} pk - The private key to mask.
 * @returns {string} The masked private key.
 */
export function maskPrivateKey(pk: string): string {
  if (pk.length < 10) return "***";
  return `${pk.substring(0, 5)}...${pk.substring(pk.length - 4)}`;
}

/**
 * Pings the given RPC URL to verify network connectivity.
 * @param {string} rpcUrl - The RPC URL to test.
 * @param {string} [name] - The resolved network name, as the caller knows it.
 *   ethers has no registered name for the CointMU chain, so without this the
 *   connection is reported as 'unknown'.
 * @returns {Promise<number>} The chain ID the node reported.
 * @throws {Error} When it is unreachable or reports no usable chain ID.
 */
export async function pingNetwork(
  rpcUrl: string,
  name?: string,
): Promise<number> {
  // An unset url is a broken entry, not an unreachable endpoint: dialing "" only
  // buys the user a NETWORK_TIMEOUT_MS wait and a message with a hole in it.
  // resolveDeployTarget() already rejects a network without one, naming
  // the file, so what still arrives here is a saved network (`wallet transfer`)
  // from a hand-edited .cmu-networks.json - `network save` refuses an empty url.
  if (!rpcUrl) {
    throw new Error(
      `${name ? `network '${name}'` : "the resolved network"} has no url.\n` +
        `\x1b[2mhint:\x1b[0m re-save it with \`cmu network save <url> --name ${name ?? "<name>"}\`.`,
    );
  }

  const { ethers } = await import("ethers");
  console.log(`Pinging ${maskUrl(rpcUrl)}...`);
  let timer: NodeJS.Timeout | undefined;
  let networkData: any;
  try {
    const provider = new ethers.JsonRpcProvider(rpcUrl);
    networkData = await Promise.race([
      provider.getNetwork(),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Timeout")),
          NETWORK_TIMEOUT_MS,
        );
      }),
    ]);
  } catch {
    throw new Error(
      `RPC endpoint ${maskUrl(rpcUrl)} is unreachable (timed out after ${NETWORK_TIMEOUT_MS}ms).\n` +
        "\x1b[2mhint:\x1b[0m check the node is running and the endpoint is correct - `cmu network list`.",
    );
  } finally {
    // A pending timer would hold the process open after a successful ping.
    clearTimeout(timer);
  }

  // `cmu deploy` hands this to scripts as CMU_CHAIN_ID; anything that is not
  // a positive integer would reach them as "NaN" or "undefined".
  const chainId = Number(networkData?.chainId);
  if (!Number.isSafeInteger(chainId) || chainId <= 0) {
    throw new Error(
      `RPC endpoint ${maskUrl(rpcUrl)} did not report a usable chain ID.\n` +
        "\x1b[2mhint:\x1b[0m check that it is an Ethereum JSON-RPC endpoint - `cmu network list`.",
    );
  }
  console.log(
    `Connected to '${name ?? networkData.name}' (chain ID ${chainId}).`,
  );
  return chainId;
}

/**
 * Executes the deployment process.
 *
 * Never calls process.exit() itself, so the --config and --ping paths can be
 * exercised without stubbing it. The single exit lives in the command handler
 * below.
 *
 * @param {DeployOptions} options - CLI deployment options.
 * @returns {Promise<void>} Resolves when the run is finished.
 * @throws {Error} When the deployment cannot proceed.
 */
export async function runDeploy(options: DeployOptions): Promise<void> {
  const deployDir = path.resolve(process.cwd(), "deploy");

  if (!existsSync(deployDir)) {
    throw new Error(
      `deploy/ directory not found at ${deployDir}.\n` +
        "\x1b[2mhint:\x1b[0m run `cmu deploy` from the root of your CointMU project.",
    );
  }

  const files = await readdir(deployDir);
  const scripts = files
    .filter((f) => f.endsWith(".ts") || f.endsWith(".js"))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  // --config / --ping exit before any deploy script runs; only the project
  // config is loaded on those paths.
  const dryRun = Boolean(options.config || options.ping);
  // The network is resolved before compiling, so a bad -n never costs a
  // compile - and, without a cmu.config, not even the trust prompt.
  const confirm = (configPath: string | null) =>
    confirmProjectTrust(
      [
        configPath,
        ...(dryRun ? [] : scripts.map((s) => path.join(deployDir, s))),
      ],
      { yes: options.yes },
    );
  const target = await resolveCommandTarget(options, confirm);

  console.log("Compiling contracts...");
  // Compile failures keep reporting themselves as "compile failed" rather than
  // being relabelled by the command that triggered the compile.
  await runCompile({ yes: options.yes }).catch(fail("compile", options));

  if (options.ping) {
    await pingNetwork(target.url, target.name);
    return;
  }

  // ~/.cmu-networks.json stores no chain ID, so it is read from the node
  // before anything uses it, and before the password prompt so an unreachable
  // node does not cost one. --config never dials and prints it as unknown;
  // past that early return, chainId is always a number.
  const chainId =
    target.chainId ??
    (options.config ? undefined : await pingNetwork(target.url, target.name));

  // The key comes last: resolving it may prompt for the session password.
  const network = await withDeployKey(target, { noPrompt: options.config });
  const privateKey = network.privateKey;

  delete process.env.PRIVATE_KEY;

  // --config prints what was resolved and stops; it never signs, so a project
  // whose only key sits in a locked .cmu-session still has a configuration
  // worth showing. Everything past the config block below does sign.
  if (!privateKey && !options.config) {
    throw new Error(
      "no private key available for signing.\n" +
        "\x1b[2mhint:\x1b[0m run `cmu wallet use <name>`, or set PRIVATE_KEY in .env or cmu.config.ts.",
    );
  }

  const { ethers } = await import("ethers");
  let wallet;
  if (privateKey) {
    try {
      wallet = new ethers.Wallet(privateKey);
    } catch {
      throw new Error(
        "invalid private key.\n" +
          "\x1b[2mhint:\x1b[0m expected a 32-byte hex key (0x-prefixed); check PRIVATE_KEY in .env or cmu.config.ts, or remove it so the session wallet is used (`cmu wallet use <name>`).",
      );
    }
  }

  console.log(`\n--- Deploy configuration ---`);
  console.log(`Network      : ${network.name}`);
  console.log(`RPC endpoint : ${maskUrl(network.url)}`);
  console.log(`Chain ID     : ${chainId ?? UNCONFIGURED_CHAIN_LABEL}`);
  // Kept as a field rather than dropped: the line existing but reading
  // "unavailable" is what tells the user no key was found, not a gap.
  console.log(`Deployer     : ${wallet ? wallet.address : NO_KEY_LABEL}`);
  if (options.config) {
    console.log(
      `Private key  : ${privateKey ? maskPrivateKey(privateKey) : NO_KEY_LABEL}`,
    );
  }
  console.log(`----------------------------\n`);

  if (options.config) {
    return;
  }

  if (scripts.length === 0) {
    console.log("No deploy scripts found in deploy/.");
    return;
  }

  console.log(
    `Found ${scripts.length} deploy script(s); running them in order...`,
  );

  const injectedEnv = {
    ...process.env,
    CMU_RPC_URL: network.url,
    CMU_CHAIN_ID: String(chainId),
    PRIVATE_KEY: privateKey,
  };

  // The scripts cannot report back (their stdio is the terminal's), so what
  // they deployed is read off the chain afterwards - see utils/deployments.
  const recording = await startRecording(
    { ...network, chainId },
    wallet!.address,
  );

  try {
    for (const script of scripts) {
      const fullPath = path.join(deployDir, script);
      const isTypeScript = path.extname(script) === ".ts";

      console.log(`\n========================================`);
      console.log(`Running ${script}`);
      console.log(`========================================\n`);

      // A .js script runs on the same Node that runs the CLI (process.execPath),
      // not on whichever "node" is first on PATH; a .ts one goes through
      // ts-node. A non-zero exit throws, so the run stops at that script.
      await run(
        isTypeScript ? "npx" : process.execPath,
        isTypeScript ? ["ts-node", fullPath] : [fullPath],
        { env: injectedEnv, label: script },
      );
    }

    console.log("\nAll deploy scripts completed.");
  } finally {
    // Also after a failed script: whatever it deployed first is on-chain.
    await recording?.finish();
  }
}

export const deployCommand = new Command("deploy")
  .description("Run the deploy scripts that broadcast contracts on-chain")
  .option("-c, --config", "Show the resolved deploy configuration and exit")
  .option("-p, --ping", "Ping the configured RPC endpoint and exit")
  .option("-n, --network <name>", "Network to deploy to")
  .addOption(
    globalNetworkOption(
      "Deploy to the network selected with `cmu network use`, signing with the `cmu wallet use` wallet",
    ),
  )
  .option(
    "-y, --yes",
    "Skip the confirmation prompt before executing project code",
  )
  .addHelpText(
    "after",
    "\nEvery script in deploy/ is executed as code and receives your decrypted\n" +
      "PRIVATE_KEY through the environment. Only deploy projects you trust; see the\n" +
      "'Trust Model' section of the README.\n\n" +
      "Afterwards, the contracts the deployer created are read off the chain and\n" +
      "recorded in deployments/<network>/<Contract>.json. Contracts created by a\n" +
      "factory, or deployed with another key, are not seen.",
  )
  .action((options: DeployOptions, command) => {
    // runDeploy reports its own compile step, so it needs the inherited
    // --verbose too, not just the options declared on `deploy` itself.
    const opts = command.optsWithGlobals() as DeployOptions;
    return runDeploy(opts).then(() => process.exit(0), fail("deploy", opts));
  });
