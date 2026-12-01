import { beforeEach, describe, expect, it } from "vitest";
import { parseEther, solidityPackedKeccak256, type Signer } from "ethers";
import {
  canBootEdr,
  expectFunction,
  startTemplateChain,
  type TemplateChain,
} from "../helpers/templateChain";

// Issue #288: the airdrop declared onlyOwner but no function used it, so
// tokens nobody claimed stayed in the contract forever. The owner can now
// recover them, but only once the claim period is over.

const CLAIM_PERIOD_SECONDS = 30 * 24 * 60 * 60;
const SUPPLY_TOKENS = 1000;
const FUNDED = parseEther("1000");
const ALLOCATION = parseEther("300");

describe.skipIf(!canBootEdr)("airdrop template", () => {
  let chain: TemplateChain;
  let claimant: Signer;
  let recipient: Signer;
  let token: Awaited<ReturnType<TemplateChain["deploy"]>>;
  let airdrop: Awaited<ReturnType<TemplateChain["deploy"]>>;

  beforeEach(async () => {
    chain = await startTemplateChain();
    // signers[0] deploys, so it is the token holder and the airdrop owner.
    [, claimant, recipient] = chain.signers;
    token = await chain.deploy("erc20", ["T", "T", SUPPLY_TOKENS]);
    // One leaf, so the root is the leaf and the proof is empty.
    const root = solidityPackedKeccak256(
      ["address", "uint256"],
      [await claimant.getAddress(), ALLOCATION],
    );
    airdrop = await chain.deploy("airdrop", [
      await token.getAddress(),
      root,
      CLAIM_PERIOD_SECONDS,
    ]);
    await (await token.transfer(await airdrop.getAddress(), FUNDED)).wait();
  });

  const claim = () =>
    (airdrop.connect(claimant) as typeof airdrop).claim(ALLOCATION, []);

  it("pays a claim made during the claim period", async () => {
    await (await claim()).wait();

    expect(await token.balanceOf(await claimant.getAddress())).toBe(ALLOCATION);
  });

  it("refuses a claim once the claim period is over", async () => {
    await chain.increaseTime(CLAIM_PERIOD_SECONDS + 1);

    await expect(claim()).rejects.toThrow(/Claim period over/);
  });

  it("lets the owner recover what is left once the claim period is over", async () => {
    expectFunction(airdrop, "recover");
    await (await claim()).wait();
    await chain.increaseTime(CLAIM_PERIOD_SECONDS + 1);

    await (await airdrop.recover(await recipient.getAddress())).wait();

    expect(await token.balanceOf(await recipient.getAddress())).toBe(
      FUNDED - ALLOCATION,
    );
    expect(await token.balanceOf(await airdrop.getAddress())).toBe(0n);
  });

  it("refuses to recover during the claim period", async () => {
    expectFunction(airdrop, "recover");

    await expect(airdrop.recover(await recipient.getAddress())).rejects.toThrow(
      /Claim period not over/,
    );
  });

  it("lets only the owner recover", async () => {
    expectFunction(airdrop, "recover");
    await chain.increaseTime(CLAIM_PERIOD_SECONDS + 1);

    await expect(
      (airdrop.connect(claimant) as typeof airdrop).recover(
        await claimant.getAddress(),
      ),
    ).rejects.toThrow(/Not authorized/);
  });
});
