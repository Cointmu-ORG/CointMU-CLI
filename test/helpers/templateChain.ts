import solc from "solc";
import {
  BrowserProvider,
  ContractFactory,
  type BaseContract,
  type InterfaceAbi,
  type Signer,
} from "ethers";
import { expect } from "vitest";
import { templates } from "../../src/templates";
import { MIN_EDR_NODE_MAJOR } from "../../src/utils/hardhat";

// Runs the scaffolding templates' Solidity on Hardhat's in-process EVM, so a
// test can check what a generated contract does, not only what its source says.

/**
 * Whether this Node can run EDR, Hardhat's EVM. Below it npm skips EDR's native
 * binary, so suites using this helper skip there; the Solidity under test
 * behaves the same on every Node, and the newer CI legs run them.
 */
export const canBootEdr =
  Number(process.versions.node.split(".")[0]) >= MIN_EDR_NODE_MAJOR;

/** The EVM version cmu compile targets by default. */
const EVM_VERSION = "paris";

interface Compiled {
  abi: InterfaceAbi;
  bytecode: string;
}

const compiled = new Map<string, Compiled>();

/**
 * Compiles one template's contract with the bundled solc, once per run.
 *
 * @param {string} template - A key of the template registry.
 * @returns {Compiled} The contract's ABI and creation bytecode.
 * @throws {Error} When solc reports an error.
 */
function compileTemplate(template: string): Compiled {
  const cached = compiled.get(template);
  if (cached) return cached;

  const { source, contract } = templates[template];
  if (!source || !contract)
    throw new Error(`template ${template} has no contract`);
  const input = {
    language: "Solidity",
    sources: { [`${contract}.sol`]: { content: source } },
    settings: {
      evmVersion: EVM_VERSION,
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
    },
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = (output.errors ?? []).filter(
    (e: { severity: string }) => e.severity === "error",
  );
  if (errors.length > 0) {
    throw new Error(
      `template ${template} does not compile:\n${errors.map((e: { formattedMessage: string }) => e.formattedMessage).join("\n")}`,
    );
  }
  const out = output.contracts[`${contract}.sol`][contract];
  const result = { abi: out.abi, bytecode: `0x${out.evm.bytecode.object}` };
  compiled.set(template, result);
  return result;
}

/** A fresh in-process chain with funded accounts and a clock to move. */
export interface TemplateChain {
  provider: BrowserProvider;
  signers: Signer[];
  /**
   * Deploys a template's contract. Asserts the constructor takes exactly the
   * arguments given, so a changed signature fails as an assertion.
   */
  deploy(
    template: string,
    args: unknown[],
    from?: Signer,
  ): Promise<BaseContract & Record<string, any>>;
  /** Moves the chain's clock forward by the given seconds and mines a block. */
  increaseTime(seconds: number): Promise<void>;
}

/**
 * Starts a new Hardhat in-process chain.
 *
 * @returns {Promise<TemplateChain>} The chain and its helpers.
 */
export async function startTemplateChain(): Promise<TemplateChain> {
  // Imported here so that loading this helper on an older Node never loads EDR.
  const { createHardhatRuntimeEnvironment } = await import("hardhat/hre");
  const hre = await createHardhatRuntimeEnvironment({});
  const { provider: raw } = await hre.network.connect();
  const provider = new BrowserProvider(raw);
  const signers = await provider.listAccounts();
  const rpc = (method: string, params: unknown[] = []) =>
    raw.request({ method, params });

  return {
    provider,
    signers,
    async deploy(template, args, from = signers[0]) {
      const { abi, bytecode } = compileTemplate(template);
      const factory = new ContractFactory(abi, bytecode, from);
      expect(
        factory.interface.deploy.inputs.map((input) => input.name),
        `${template} constructor arguments`,
      ).toHaveLength(args.length);
      const contract = await factory.deploy(...args);
      await contract.waitForDeployment();
      return contract as BaseContract & Record<string, any>;
    },
    async increaseTime(seconds) {
      await rpc("evm_increaseTime", [seconds]);
      await rpc("evm_mine");
    },
  };
}

/**
 * Asserts a contract has a function before a test calls it, so a template
 * that lacks it fails as an assertion rather than a TypeError.
 *
 * @param {BaseContract} contract - The deployed contract.
 * @param {string} name - The function name.
 */
export function expectFunction(contract: BaseContract, name: string): void {
  expect(contract.interface.getFunction(name), `${name}()`).not.toBeNull();
}
