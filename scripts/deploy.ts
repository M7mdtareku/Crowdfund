import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createWalletClient, defineChain, http, parseEther, publicActions } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hardhat, sepolia } from "viem/chains";
import { CROWDFUNDING_ABI, CROWDFUNDING_BYTECODE } from "../src/lib/contract";
import { LOCAL_DEV_ACCOUNTS } from "../src/lib/devAccounts";

const rootDir = resolve(import.meta.dirname, "..");
const deploymentsPath = resolve(rootDir, "src/lib/deployments.json");

async function main() {
  const rpcUrl = process.env.RPC_URL ?? "http://127.0.0.1:8545";
  const privateKey = (process.env.PRIVATE_KEY ??
    LOCAL_DEV_ACCOUNTS[0].privateKey) as `0x${string}`;
  const campaignName =
    process.env.CAMPAIGN_NAME ?? "Open Source Crowdfund #1";
  const goalEth = process.env.CAMPAIGN_GOAL_ETH ?? "5";
  const durationSeconds = Number(
    process.env.CAMPAIGN_DURATION_SECONDS ?? 7 * 24 * 60 * 60
  );

  const account = privateKeyToAccount(privateKey);
  const probeClient = createWalletClient({
    account,
    transport: http(rpcUrl),
  }).extend(publicActions);

  const chainId = await probeClient.getChainId();
  const chain =
    chainId === 31337
      ? hardhat
      : chainId === 11155111
        ? sepolia
        : defineChain({
            id: chainId,
            name: `Chain ${chainId}`,
            nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
            rpcUrls: { default: { http: [rpcUrl] } },
          });

  const client = createWalletClient({
    account,
    chain,
    transport: http(rpcUrl),
  }).extend(publicActions);

  console.log(`Deploying CrowdFunding to chain ${chainId} (${rpcUrl})...`);
  console.log(`  Owner: ${account.address}`);
  console.log(`  Name: ${campaignName}`);
  console.log(`  Goal: ${goalEth} ETH`);
  console.log(`  Duration: ${durationSeconds}s`);

  const hash = await client.deployContract({
    abi: CROWDFUNDING_ABI,
    bytecode: CROWDFUNDING_BYTECODE,
    args: [campaignName, parseEther(goalEth), BigInt(durationSeconds)],
  });

  const receipt = await client.waitForTransactionReceipt({ hash });
  if (!receipt.contractAddress) {
    throw new Error("Contract deployment failed: missing contractAddress");
  }

  const existing = JSON.parse(readFileSync(deploymentsPath, "utf8"));
  existing[String(chainId)] = {
    address: receipt.contractAddress,
    name: campaignName,
    goalEth,
    durationSeconds,
    deployedAt: new Date().toISOString(),
  };
  writeFileSync(deploymentsPath, JSON.stringify(existing, null, 2));

  console.log(`Deployed at: ${receipt.contractAddress}`);
  console.log(`Tx hash: ${hash}`);
}

main().catch((err) => {
  console.error("Deployment failed:", err);
  process.exit(1);
});
