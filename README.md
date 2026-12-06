# CrowdFund DApp

A full-stack decentralized crowdfunding application built around [`smartcontract.sol`](./smartcontract.sol) using **Next.js**, **TypeScript**, **wagmi**, **viem**, **solc**, and **Ganache** (local EVM).

## Features

- **Smart Contract ([`smartcontract.sol`](./smartcontract.sol))**:
  - Public getters (`name`, `goal`, `duration`, `deadline`, `startTime`, `owner`, `totalContributions`, `contributions`, `getContribute`, `gained`, `goalReached`, `ended`)
  - Events (`Contributed`, `Withdrawn`)
  - `contribute()` payable function with deadline enforcement
  - `withdraw()` owner-only withdrawal once `ended()` and `goalReached()` are satisfied
- **Local Dev Network + MetaMask / Browser Wallet Support**:
  - Built-in local EVM node (`http://127.0.0.1:8545`, Chain ID `31337`) with 3 prefunded test accounts (10,000 ETH each)
  - In-app **Local Dev Wallet** account switcher (Owner / Alice / Bob) plus **Injected Wallet** (MetaMask, Rabby, etc.) for Sepolia & Mainnet
  - Local Dev Time Controls (`+5m`, `+1h`, `+1d`, `Jump Past Deadline`) to test campaign expiration and owner withdrawal immediately
- **Multi-Campaign UI**:
  - Deploy new `CrowdFunding` campaigns directly from the UI
  - Load and switch between any deployed `CrowdFunding` contract addresses
  - Real-time funding progress, countdown timer, contributor lookup (`getContribute`), and live `Contributed` / `Withdrawn` event feed

## Quick Start

1. **Install dependencies**:
   ```bash
   bun install
   ```

2. **Compile the smart contract** (generates `artifacts/CrowdFunding.json` & `src/lib/contract.ts`):
   ```bash
   bun run compile
   ```

3. **Run smart contract tests**:
   ```bash
   bun run test:contract
   ```

4. **Start the local blockchain (auto-deploys an initial campaign)**:
   ```bash
   bun run node
   ```

5. **In a second terminal, start the DApp frontend**:
   ```bash
   bun run dev
   ```
   Open [http://localhost:3000](http://localhost:3000), click **Local Dev Wallet**, and start contributing or deploying campaigns.

## Deploying to Sepolia / Other Networks

```bash
RPC_URL="https://sepolia.infura.io/v3/YOUR_KEY" \
PRIVATE_KEY="0xYOUR_PRIVATE_KEY" \
CAMPAIGN_NAME="My Campaign" \
CAMPAIGN_GOAL_ETH="1" \
CAMPAIGN_DURATION_SECONDS="604800" \
bun run deploy
```

Or connect MetaMask directly in the UI, switch to **Sepolia**, and click **Deploy New Campaign**.
