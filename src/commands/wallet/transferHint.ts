import type { JsonRpcProvider } from "ethers";

/**
 * How long the hint after an unconfirmed transfer waits for eth_mining. It
 * only picks the hint's wording, so it is kept short.
 */
export const MINING_PROBE_TIMEOUT_MS = 3_000;

/**
 * JSON-RPC codes for "no such method": -32601 is the spec's, -32004 is what
 * EDR (the local DevNet) answers for eth_mining.
 */
const UNSUPPORTED_RPC_CODES = [-32601, -32004];

/**
 * Whether a provider error means the node does not have the method at all.
 * ethers maps geth's "the method ... does not exist" to UNSUPPORTED_OPERATION
 * but wraps EDR's -32004 as UNKNOWN_ERROR, so both shapes are checked.
 *
 * @param {unknown} error - The rejection from provider.send().
 * @returns {boolean} True when the method is unsupported.
 */
function isUnsupported(error: unknown): boolean {
  const e = error as { code?: unknown; error?: { code?: unknown } } | null;
  return (
    e?.code === "UNSUPPORTED_OPERATION" ||
    UNSUPPORTED_RPC_CODES.includes(e?.error?.code as number)
  );
}

/**
 * Resolves a request to null when the node does not support it. Anything
 * else still rejects.
 *
 * @param {Promise<T>} request - The pending RPC call.
 * @returns {Promise<T | null>} Its result, or null when unsupported.
 */
async function optional<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (isUnsupported(error)) return null;
    throw error;
  }
}

/** Every unconfirmed-transfer hint ends with this: a retry can send twice. */
const RECHECK_BALANCE = "check `cmu wallet balance` before sending again.";

/**
 * The hint for a transfer that was sent but is not confirmed, worded for what
 * the node can do. The local DevNet has no eth_mining and puts each
 * transaction in a block at once; a geth node only makes blocks while it
 * mines.
 *
 * @param {JsonRpcProvider} provider - Provider for the active network.
 * @returns {Promise<string>} The hint, without the "hint:" prefix.
 */
export async function unconfirmedHint(
  provider: JsonRpcProvider,
): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const noAnswer = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), MINING_PROBE_TIMEOUT_MS);
  });
  // A node that fails or does not answer gets the generic hint (undefined).
  const mining = await Promise.race([
    optional<boolean>(provider.send("eth_mining", [])),
    noAnswer,
  ])
    .catch(() => undefined)
    .finally(() => clearTimeout(timer));

  if (mining === null) {
    return `the local DevNet puts each transaction in a block at once, so a missing confirmation means the node stopped or dropped it - check it is still running (\`cmu node start\`), then ${RECHECK_BALANCE}`;
  }
  if (mining === true) {
    return `this node is mining, but the first block after a start can take minutes while ethash builds its DAG - wait a little, then ${RECHECK_BALANCE}`;
  }
  if (mining === false) {
    return `this node is not mining, so no new block will confirm the transfer until its operator starts mining - ${RECHECK_BALANCE}`;
  }
  return `the node did not answer a follow-up check - make sure it is still reachable, then ${RECHECK_BALANCE}`;
}
