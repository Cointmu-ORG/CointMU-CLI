import { beforeEach, describe, expect, it } from "vitest";
import { parseEther, type Signer } from "ethers";
import {
  canBootEdr,
  expectFunction,
  startTemplateChain,
  type TemplateChain,
} from "../helpers/templateChain";

// Issue #288 (staking part): onlyOwner was declared but unused, so reward
// tokens sent to the contract could never be taken back out. The owner can
// now recover reward tokens, but never the stakers' staked principal.

const SUPPLY_TOKENS = 1000;
const RATE_PER_SECOND = 1;
const STAKE = parseEther("100");
const REWARDS = parseEther("50");

describe.skipIf(!canBootEdr)("staking template", () => {
  let chain: TemplateChain;
  let staker: Signer;
  let recipient: string;

  beforeEach(async () => {
    chain = await startTemplateChain();
    // signers[0] deploys, so it is the token holder and the staking owner.
    staker = chain.signers[1];
    recipient = await chain.signers[2].getAddress();
  });

  /** Deploys staking for the given tokens and funds it with REWARDS. */
  const deployStaking = async (
    stakingToken: Awaited<ReturnType<TemplateChain["deploy"]>>,
    rewardToken: Awaited<ReturnType<TemplateChain["deploy"]>>,
  ) => {
    const staking = await chain.deploy("staking", [
      await stakingToken.getAddress(),
      await rewardToken.getAddress(),
      RATE_PER_SECOND,
    ]);
    await (
      await rewardToken.transfer(await staking.getAddress(), REWARDS)
    ).wait();
    return staking;
  };

  it("lets the owner recover reward tokens", async () => {
    const stakingToken = await chain.deploy("erc20", ["S", "S", SUPPLY_TOKENS]);
    const rewardToken = await chain.deploy("erc20", ["R", "R", SUPPLY_TOKENS]);
    const staking = await deployStaking(stakingToken, rewardToken);
    expectFunction(staking, "recoverRewards");

    await (await staking.recoverRewards(recipient, REWARDS)).wait();

    expect(await rewardToken.balanceOf(recipient)).toBe(REWARDS);
  });

  it("lets only the owner recover reward tokens", async () => {
    const stakingToken = await chain.deploy("erc20", ["S", "S", SUPPLY_TOKENS]);
    const rewardToken = await chain.deploy("erc20", ["R", "R", SUPPLY_TOKENS]);
    const staking = await deployStaking(stakingToken, rewardToken);
    expectFunction(staking, "recoverRewards");

    await expect(
      (staking.connect(staker) as typeof staking).recoverRewards(
        recipient,
        REWARDS,
      ),
    ).rejects.toThrow(/Not authorized/);
  });

  /** Deploys staking with one token for both roles; the staker stakes STAKE. */
  const stakeSameToken = async () => {
    const token = await chain.deploy("erc20", ["S", "S", SUPPLY_TOKENS]);
    const staking = await deployStaking(token, token);
    expectFunction(staking, "recoverRewards");
    await (await token.transfer(await staker.getAddress(), STAKE)).wait();
    const asStaker = staking.connect(staker) as typeof staking;
    await (
      await (token.connect(staker) as typeof token).approve(
        await staking.getAddress(),
        STAKE,
      )
    ).wait();
    await (await asStaker.stake(STAKE)).wait();
    return { token, staking, asStaker };
  };

  it("never recovers staked principal when both tokens are the same", async () => {
    const { token, staking } = await stakeSameToken();

    await expect(
      staking.recoverRewards(recipient, REWARDS + 1n),
    ).rejects.toThrow(/Exceeds recoverable rewards/);
    await (await staking.recoverRewards(recipient, REWARDS)).wait();
    expect(await token.balanceOf(await staking.getAddress())).toBe(STAKE);
  });

  it("releases the principal guard once the stake is withdrawn", async () => {
    const { token, staking, asStaker } = await stakeSameToken();
    await (await asStaker.withdraw(STAKE)).wait();

    await expect(
      staking.recoverRewards(recipient, REWARDS),
    ).resolves.toBeDefined();
    expect(await token.balanceOf(recipient)).toBe(REWARDS);
  });
});
