import { existsSync, readFileSync } from "fs";
import * as path from "path";
import { Command } from "commander";
import { readRecord, verifyDeployed } from "../utils/deployments";
import { fail } from "../utils/errors";
import { maskUrl } from "../utils/maskUrl";
import {
  globalNetworkOption,
  resolveCommandTarget,
} from "../utils/deployTarget";
import { withDeployKey } from "../utils/network";
import { confirmProjectTrust } from "../utils/trust";
import { pingNetwork } from "./deploy";

/** Shown in place of an address when --no-signer left the signer out. */
const NO_SIGNER_LABEL = "none (--no-signer)";

/** Shown in place of an address when no key was found anywhere. */
const NO_KEY_LABEL =
  "none (no key) - run `cmu wallet use <name>`, or set PRIVATE_KEY in .env or cmu.config.ts";

interface ConsoleOptions {
  network?: string;
  /** -g: the network `cmu network use` selected. */
  global?: boolean;
  /** Commander sets this to false for --no-signer; it defaults to true. */
  signer?: boolean;
  verbose?: boolean;
  yes?: boolean;
}

/**
 * Resolves everything the REPL needs before it opens: the network, a provider
 * and, when a key is available, a signer connected to that provider.
 *
 * A missing key is not an error. The common reason to open a console is to
 * read - "what is totalSupply right now" - so `signer` is simply left
 * undefined and the REPL still starts, the same way `hardhat console` and
 * `truffle console` always hand you a provider and only sometimes a signer.
 *
 * Does no network I/O of its own: constructing a provider dials nothing, which
 * keeps this half of the command testable without a node or a fake ethers.
 *
 * @param {ConsoleOptions} [options] - CLI options.
 * @returns {Promise<{ network: object, provider: object, signer: object | undefined }>}
 *   The resolved network configuration, provider and optional signer.
 * @throws {Error} When the project is not trusted, the network cannot be
 *   resolved, or a key is present but unusable.
 */
export async function resolveConsoleContext(options: ConsoleOptions = {}) {
  // Resolving the network require()s cmu.config.ts, which is arbitrary project
  // code, so gate it the same way `cmu compile` does. Only the config file is
  // listed: unlike deploy, the console never executes deploy/. --no-signer
  // decrypts nothing, so it gets compile's wording rather than the key warning.
  // Without a config, a bad -n fails before the gate.
  const target = await resolveCommandTarget(options, (configPath) =>
    confirmProjectTrust([configPath], {
      yes: options.yes,
      variant: options.signer === false ? "readOnly" : "default",
    }),
  );

  // --no-signer skips the session password prompt entirely, so a read-only
  // console can open in a project whose .cmu-session is locked.
  const network = await withDeployKey(target, {
    noPrompt: options.signer === false,
  });

  const { ethers } = await import("ethers");
  // staticNetwork: detect the chain once and then pin it, so every call typed
  // at the prompt is one request instead of two. Pinning the configured
  // chainId instead would let a wrong config sign for the wrong chain.
  const provider = new ethers.JsonRpcProvider(network.url, undefined, {
    staticNetwork: true,
  });

  let signer;
  if (options.signer !== false && network.privateKey) {
    try {
      signer = new ethers.Wallet(network.privateKey, provider);
    } catch {
      throw new Error(
        "invalid private key.\n" +
          "\x1b[2mhint:\x1b[0m expected a 32-byte hex key (0x-prefixed); run `cmu console --no-signer` to start read-only.",
      );
    }
  }

  return { network, provider, signer };
}

/**
 * Builds the REPL's `getContract(name, address)` over a provider and, when
 * there is one, a signer.
 *
 * The address is required, and this never looks one up: resolving a name from
 * the per-network deployment records is `getDeployed(name)`, which has to read
 * the chain to check the record and so is async. Keeping the two apart keeps
 * this one synchronous whatever it is passed. The flat deployments/<Contract>.json
 * older scaffolds wrote is read by neither: it is not per network, so it could
 * point the console at a contract on the wrong chain.
 *
 * Synchronous on purpose: it reads one local file, and returning the contract
 * rather than a promise keeps `getContract("Token", "0x...").totalSupply()`
 * from needing two awaits at the prompt.
 *
 * @param {object} ctx - The REPL's provider and optional signer.
 * @returns {(name: string, address: string) => object} The bound helper.
 */
export function makeGetContract(ctx: { provider: any; signer?: any }) {
  const { ethers } = require("ethers");

  return function getContract(name: string, address: string) {
    if (!address) {
      throw new Error(
        "getContract(name, address) requires an address.\n" +
          '\x1b[2mhint:\x1b[0m if it was deployed with `cmu deploy`, use `await getDeployed("Name")` (run `cmu deploy` first if it has no record yet); otherwise pass the address: `getContract("Name", "0x...")`.',
      );
    }
    // ethers treats a non-address string as a possible ENS name and resolves it
    // asynchronously, so without this the mistake surfaces as a connection
    // error from somewhere else entirely.
    if (!ethers.isAddress(address)) {
      throw new Error(
        `'${address}' is not a valid contract address.\n` +
          "\x1b[2mhint:\x1b[0m expected a 0x-prefixed 20-byte address.",
      );
    }

    const artifactPath = path.resolve(
      process.cwd(),
      "artifacts",
      `${name}.json`,
    );
    if (!existsSync(artifactPath)) {
      throw new Error(
        `artifact for '${name}' not found at artifacts/${name}.json.\n` +
          "\x1b[2mhint:\x1b[0m run `cmu compile` first; the name is the contract name, not the .sol file name.",
      );
    }

    let abi;
    try {
      abi = JSON.parse(readFileSync(artifactPath, "utf8")).abi;
    } catch {
      // Unreadable JSON and a missing abi have the same fix, so they share the
      // message below.
    }
    if (!Array.isArray(abi)) {
      throw new Error(
        `artifacts/${name}.json is not a usable artifact (no abi).\n` +
          "\x1b[2mhint:\x1b[0m delete it and run `cmu compile` again.",
      );
    }

    return new ethers.Contract(address, abi, ctx.signer ?? ctx.provider);
  };
}

/**
 * Builds the REPL's `getDeployed(name)`: the contract recorded for `name` on
 * the console's network by `cmu deploy`, as getContract() would attach it.
 *
 * Always async, since every call checks the record against the chain first
 * (see verifyDeployed): a restarted devnet, a record from someone else's
 * clone, or source edited since the deploy each fail here instead of handing
 * back a contract at the wrong address. Each successful resolve prints where
 * the address came from, so a recorded address is never used silently.
 *
 * @param {object} ctx - The REPL's provider, optional signer and network name.
 * @returns {(name: string) => Promise<object>} The bound helper.
 */
export function makeGetDeployed(ctx: {
  provider: any;
  signer?: any;
  network: string;
}) {
  const getContract = makeGetContract(ctx);

  return async function getDeployed(name: string) {
    const cwd = process.cwd();
    const { record, file } = await readRecord(cwd, ctx.network, name);
    // Before the chain is asked anything: a missing or abi-less artifact has
    // getContract's own error and hint.
    const contract = getContract(name, record.address);
    await verifyDeployed(ctx.provider, cwd, record);

    console.log(
      `getDeployed: ${name} -> ${record.address} on '${ctx.network}' (chain ${record.chainId}), recorded ${record.timestamp} from ${file}`,
    );
    return contract;
  };
}

/**
 * What the configuration block prints for the signer. Without one, the label
 * says why: --no-signer was passed on purpose, so it gets no "how to add a key"
 * hint; only a console that found no key at all does.
 *
 * @param {object | undefined} signer - The resolved signer, if any.
 * @param {ConsoleOptions} options - CLI options.
 * @returns {string} The signer's address, or the matching "none" label.
 */
export function signerLabel(
  signer: { address: string } | undefined,
  options: ConsoleOptions,
): string {
  if (signer) return signer.address;
  return options.signer === false ? NO_SIGNER_LABEL : NO_KEY_LABEL;
}

/**
 * Opens the interactive console.
 *
 * Never calls process.exit() itself, following runDeploy(); the single exit
 * lives in the command handler below.
 *
 * @param {ConsoleOptions} options - CLI options.
 * @returns {Promise<void>} Resolves once the REPL is closed.
 */
export async function runConsole(options: ConsoleOptions = {}): Promise<void> {
  const { network, provider, signer } = await resolveConsoleContext(options);

  // Fail here, with the endpoint named, rather than opening a REPL in which
  // every call the user types errors out.
  const liveChainId = await pingNetwork(network.url, network.name);

  console.log(`\n--- Console configuration ---`);
  console.log(`Network      : ${network.name}`);
  console.log(`RPC endpoint : ${maskUrl(network.url)}`);
  // ~/.cmu-networks.json stores no chain ID; the node's stands in for it.
  console.log(`Chain ID     : ${network.chainId ?? liveChainId}`);
  console.log(`Signer       : ${signerLabel(signer, options)}`);
  console.log(
    `Preloaded    : provider, signer, ethers, getContract(name, address), getDeployed(name)`,
  );
  console.log(`-----------------------------\n`);

  const repl = await import("node:repl");
  const { ethers } = await import("ethers");

  // useGlobal: the REPL would otherwise evaluate in its own vm realm, where a
  // Uint8Array typed at the prompt fails ethers' `instanceof Uint8Array`
  // checks and every bytes-taking call rejects it as an invalid BytesLike.
  // The default eval already supports top-level await, so there is no custom
  // eval here - and breakEvalOnSigint could not be set alongside one anyway.
  const server = repl.start({
    prompt: "cmu> ",
    useGlobal: true,
    breakEvalOnSigint: true,
  });
  Object.assign(server.context, {
    provider,
    signer,
    ethers,
    getContract: makeGetContract({ provider, signer }),
    getDeployed: makeGetDeployed({ provider, signer, network: network.name }),
  });

  // The REPL owns stdin and SIGINT from here: Ctrl+C interrupts the running
  // eval, and .exit / Ctrl+D end the session. A SIGINT handler of our own
  // would kill the process on the first Ctrl+C instead.
  await new Promise<void>((resolve) => server.on("exit", () => resolve()));
  provider.destroy();
}

export const consoleCommand = new Command("console")
  .description("Open an interactive REPL against the configured network")
  .option("-n, --network <name>", "Network to connect to")
  .addOption(
    globalNetworkOption(
      "Connect to the network selected with `cmu network use`, signing with the `cmu wallet use` wallet",
    ),
  )
  .option(
    "--no-signer",
    "Start read-only: skip signer resolution and the session password prompt",
  )
  .option(
    "-y, --yes",
    "Skip the confirmation prompt before executing project code",
  )
  .addHelpText(
    "after",
    "\ncmu.config.ts/js is executed as code from the project directory, and the\n" +
      "REPL then runs whatever you type with your full environment, including any\n" +
      "key it decrypted. Only open a console in projects you trust; see the\n" +
      "'Trust Model' section of the README.",
  )
  .action((options: ConsoleOptions, command) => {
    // No blanket hint here: the console can fail on the config, the network,
    // the endpoint or the wallet session, and each of those errors already
    // carries the hint that fits it.
    const opts = command.optsWithGlobals() as ConsoleOptions;
    return runConsole(opts).then(() => process.exit(0), fail("console", opts));
  });
