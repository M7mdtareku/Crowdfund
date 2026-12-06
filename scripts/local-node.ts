import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import ganache from "ganache";
import { createWalletClient, http, parseEther, publicActions, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hardhat as viemHardhat } from "viem/chains";
import { CROWDFUNDING_ABI, CROWDFUNDING_BYTECODE } from "../src/lib/contract";
import { LOCAL_DEV_ACCOUNTS } from "../src/lib/devAccounts";

const PORT = Number(process.env.RPC_PORT ?? 8545);
const HOST = process.env.RPC_HOST ?? "127.0.0.1";
const rootDir = resolve(import.meta.dirname, "..");
const deploymentsPath = resolve(rootDir, "src/lib/deployments.json");

async function main() {
  const server = ganache.server({
    chain: {
      chainId: 31337,
      hardfork: "shanghai",
    },
    wallet: {
      accounts: LOCAL_DEV_ACCOUNTS.map((acc) => ({
        secretKey: acc.privateKey,
        balance: toHex(parseEther("10000")),
      })),
    },
    logging: {
      quiet: true,
    },
  });

  await server.listen(PORT, HOST);

  const rpcUrl = `http://${HOST}:${PORT}`;
  console.log(`\nLocal EVM node (Ganache / Chain ID 31337) running at ${rpcUrl}`);
  console.log("Prefunded test accounts (10,000 ETH each):");
  for (const acc of LOCAL_DEV_ACCOUNTS) {
    console.log(`  - ${acc.label}: ${acc.address}`);
  }

  if (process.env.AUTO_DEPLOY !== "false") {
    const owner = privateKeyToAccount(LOCAL_DEV_ACCOUNTS[0].privateKey);
    const walletClient = createWalletClient({
      account: owner,
      chain: viemHardhat,
      transport: http(rpcUrl),
    }).extend(publicActions);

    const campaignName =
      process.env.CAMPAIGN_NAME ?? "Open Source Crowdfund #1";
    const goalEth = process.env.CAMPAIGN_GOAL_ETH ?? "5";
    const durationSeconds = Number(
      process.env.CAMPAIGN_DURATION_SECONDS ?? 7 * 24 * 60 * 60
    );

    const hash = await walletClient.deployContract({
      abi: CROWDFUNDING_ABI,
      bytecode: CROWDFUNDING_BYTECODE,
      args: [campaignName, parseEther(goalEth), BigInt(durationSeconds)],
    });
    const receipt = await walletClient.waitForTransactionReceipt({ hash });

    if (receipt.contractAddress) {
      const existing = JSON.parse(readFileSync(deploymentsPath, "utf8"));
      existing["31337"] = {
        address: receipt.contractAddress,
        name: campaignName,
        goalEth,
        durationSeconds,
        deployedAt: new Date().toISOString(),
      };
      writeFileSync(deploymentsPath, JSON.stringify(existing, null, 2));
      console.log(
        `\nDeployed initial CrowdFunding ("${campaignName}", Goal: ${goalEth} ETH) -> ${receipt.contractAddress}`
      );
      console.log(`Saved deployment to src/lib/deployments.json`);
    }
  }

  console.log("\nPress Ctrl+C to stop the local blockchain.\n");
}

main().catch((err) => {
  console.error("Failed to start local node:", err);
  process.exit(1);
});
