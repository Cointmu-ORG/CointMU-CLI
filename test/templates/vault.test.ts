import { beforeEach, describe, expect, it } from "vitest";
import { parseEther, type Signer } from "ethers";
import {
  canBootEdr,
  startTemplateChain,
  type TemplateChain,
} from "../helpers/templateChain";

// Issue #289: the vault started the timelock when a transaction was submitted,
// so one left unconfirmed for longer than the delay could execute the moment
// it was approved. The delay now starts when the transaction reaches quorum.

const DELAY_SECONDS = 2 * 24 * 60 * 60;
const DEPOSIT = parseEther("1");
const PAYOUT = parseEther("0.25");

describe.skipIf(!canBootEdr)("vault template", () => {
  let chain: TemplateChain;
  let first: Signer;
  let second: Signer;
  let payee: string;
  let vault: Awaited<ReturnType<TemplateChain["deploy"]>>;

  beforeEach(async () => {
    chain = await startTemplateChain();
    [first, second] = chain.signers;
    payee = await chain.signers[2].getAddress();
    vault = await chain.deploy("vault", [
      [await first.getAddress(), await second.getAddress()],
      2,
      DELAY_SECONDS,
    ]);
    await (
      await first.sendTransaction({
        to: await vault.getAddress(),
        value: DEPOSIT,
      })
    ).wait();
    await (await vault.submit(payee, PAYOUT, "0x")).wait();
  });

  const confirmBy = async (owner: Signer) =>
    (await (vault.connect(owner) as typeof vault).confirm(0)).wait();

  it("waits the full delay after quorum, however long the submission sat", async () => {
    await confirmBy(first);
    await chain.increaseTime(DELAY_SECONDS);
    await confirmBy(second);

    await expect(vault.execute(0)).rejects.toThrow(/Timelock not elapsed/);
  });

  it("executes once the delay has passed since quorum", async () => {
    const before = await chain.provider.getBalance(payee);
    await confirmBy(first);
    await confirmBy(second);
    await chain.increaseTime(DELAY_SECONDS);

    const receipt = await (await vault.execute(0)).wait();

    // At the receipt's block: ethers answers a repeated identical request
    // from a short-lived cache, which would return the balance from before.
    expect(await chain.provider.getBalance(payee, receipt.blockNumber)).toBe(
      before + PAYOUT,
    );
  });

  it("still needs quorum, whatever the clock says", async () => {
    await confirmBy(first);
    await chain.increaseTime(DELAY_SECONDS);

    await expect(vault.execute(0)).rejects.toThrow(
      /Insufficient confirmations/,
    );
  });
});
