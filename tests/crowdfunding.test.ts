import { describe, expect, test } from "bun:test";
import ganache from "ganache";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  custom,
  getAddress,
  parseEther,
  parseEventLogs,
  toHex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { CROWDFUNDING_ABI, CROWDFUNDING_BYTECODE } from "../src/lib/contract";
import { LOCAL_DEV_ACCOUNTS } from "../src/lib/devAccounts";

describe("CrowdFunding smart contract", () => {
  const ownerAccount = privateKeyToAccount(LOCAL_DEV_ACCOUNTS[0].privateKey);
  const aliceAccount = privateKeyToAccount(LOCAL_DEV_ACCOUNTS[1].privateKey);

  async function setupContract(goalEth = "2", durationSeconds = 3600) {
    const provider = ganache.provider({
      chain: {
        chainId: 31337,
        hardfork: "shanghai",
      },
      wallet: {
        accounts: LOCAL_DEV_ACCOUNTS.map((acc) => ({
          secretKey: acc.privateKey,
          balance: toHex(parseEther("1000")),
        })),
      },
      logging: {
        quiet: true,
      },
    });

    const transport = custom(provider as Parameters<typeof custom>[0]);
    const publicClient = createPublicClient({ chain: hardhat, transport });
    const testClient = createTestClient({
      chain: hardhat,
      mode: "ganache",
      transport,
    });
    const ownerWallet = createWalletClient({
      account: ownerAccount,
      chain: hardhat,
      transport,
    });
    const aliceWallet = createWalletClient({
      account: aliceAccount,
      chain: hardhat,
      transport,
    });

    const hash = await ownerWallet.deployContract({
      abi: CROWDFUNDING_ABI,
      bytecode: CROWDFUNDING_BYTECODE,
      args: ["Test Campaign", parseEther(goalEth), BigInt(durationSeconds)],
    });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    const contractAddress = receipt.contractAddress!;
    return { provider, publicClient, testClient, ownerWallet, aliceWallet, contractAddress };
  }

  test("initializes campaign state correctly", async () => {
    const { provider, publicClient, contractAddress } = await setupContract("5", 7200);
    try {
      const [name, goal, duration, startTime, deadline, owner, gained, goalReached, ended] =
        await Promise.all([
          publicClient.readContract({ address: contractAddress, abi: CROWDFUNDING_ABI, functionName: "name" }),
          publicClient.readContract({ address: contractAddress, abi: CROWDFUNDING_ABI, functionName: "goal" }),
          publicClient.readContract({ address: contractAddress, abi: CROWDFUNDING_ABI, functionName: "duration" }),
          publicClient.readContract({ address: contractAddress, abi: CROWDFUNDING_ABI, functionName: "startTime" }),
          publicClient.readContract({ address: contractAddress, abi: CROWDFUNDING_ABI, functionName: "deadline" }),
          publicClient.readContract({ address: contractAddress, abi: CROWDFUNDING_ABI, functionName: "owner" }),
          publicClient.readContract({ address: contractAddress, abi: CROWDFUNDING_ABI, functionName: "gained" }),
          publicClient.readContract({ address: contractAddress, abi: CROWDFUNDING_ABI, functionName: "goalReached" }),
          publicClient.readContract({ address: contractAddress, abi: CROWDFUNDING_ABI, functionName: "ended" }),
        ]);

      expect(name).toBe("Test Campaign");
      expect(goal).toBe(parseEther("5"));
      expect(duration).toBe(7200n);
      expect(deadline).toBe(startTime + 7200n);
      expect(getAddress(owner)).toBe(getAddress(ownerAccount.address));
      expect(gained).toBe(0n);
      expect(goalReached).toBe(false);
      expect(ended).toBe(false);
    } finally {
      await provider.disconnect();
    }
  });

  test("accepts contributions, updates totals, emits Contributed, and reaches goal", async () => {
    const { provider, publicClient, aliceWallet, contractAddress } = await setupContract("2", 3600);
    try {
      const txHash = await aliceWallet.writeContract({
        address: contractAddress,
        abi: CROWDFUNDING_ABI,
        functionName: "contribute",
        value: parseEther("2.5"),
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });

      const logs = parseEventLogs({
        abi: CROWDFUNDING_ABI,
        eventName: "Contributed",
        logs: receipt.logs,
      });
      expect(logs.length).toBe(1);
      expect(getAddress(logs[0].args.contributor)).toBe(getAddress(aliceAccount.address));
      expect(logs[0].args.amount).toBe(parseEther("2.5"));
      expect(logs[0].args.totalContributions).toBe(parseEther("2.5"));

      const aliceContrib = await publicClient.readContract({
        address: contractAddress,
        abi: CROWDFUNDING_ABI,
        functionName: "getContribute",
        args: [aliceAccount.address],
      });
      const goalReached = await publicClient.readContract({
        address: contractAddress,
        abi: CROWDFUNDING_ABI,
        functionName: "goalReached",
      });

      expect(aliceContrib).toBe(parseEther("2.5"));
      expect(goalReached).toBe(true);
    } finally {
      await provider.disconnect();
    }
  });

  test("enforces deadline and allows owner withdraw after campaign ends", async () => {
    const { provider, publicClient, testClient, ownerWallet, aliceWallet, contractAddress } =
      await setupContract("2", 600);
    try {
      await aliceWallet.writeContract({
        address: contractAddress,
        abi: CROWDFUNDING_ABI,
        functionName: "contribute",
        value: parseEther("3"),
      });

      // Cannot withdraw before ended()
      await expect(
        ownerWallet.writeContract({
          address: contractAddress,
          abi: CROWDFUNDING_ABI,
          functionName: "withdraw",
        })
      ).rejects.toThrow();

      // Advance time past deadline
      await provider.request({ method: "evm_increaseTime", params: [605] });
      await provider.request({ method: "evm_mine", params: [] });

      const ended = await publicClient.readContract({
        address: contractAddress,
        abi: CROWDFUNDING_ABI,
        functionName: "ended",
      });
      expect(ended).toBe(true);

      // Contributing after deadline fails
      await expect(
        aliceWallet.writeContract({
          address: contractAddress,
          abi: CROWDFUNDING_ABI,
          functionName: "contribute",
          value: parseEther("1"),
        })
      ).rejects.toThrow();

      // Non-owner cannot withdraw
      await expect(
        aliceWallet.writeContract({
          address: contractAddress,
          abi: CROWDFUNDING_ABI,
          functionName: "withdraw",
        })
      ).rejects.toThrow();

      // Owner withdraws successfully
      const ownerBalanceBefore = await publicClient.getBalance({ address: ownerAccount.address });
      const withdrawTx = await ownerWallet.writeContract({
        address: contractAddress,
        abi: CROWDFUNDING_ABI,
        functionName: "withdraw",
      });
      const withdrawReceipt = await publicClient.waitForTransactionReceipt({ hash: withdrawTx });
      const ownerBalanceAfter = await publicClient.getBalance({ address: ownerAccount.address });
      const contractBalanceAfter = await publicClient.getBalance({ address: contractAddress });

      const withdrawLogs = parseEventLogs({
        abi: CROWDFUNDING_ABI,
        eventName: "Withdrawn",
        logs: withdrawReceipt.logs,
      });
      expect(withdrawLogs.length).toBe(1);
      expect(withdrawLogs[0].args.amount).toBe(parseEther("3"));
      expect(contractBalanceAfter).toBe(0n);
      expect(ownerBalanceAfter).toBeGreaterThan(ownerBalanceBefore + parseEther("2.9"));
    } finally {
      await provider.disconnect();
    }
  }, 15000);
});
