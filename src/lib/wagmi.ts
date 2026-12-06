import { createConnector, createConfig, http, injected } from "wagmi";
import { hardhat, mainnet, sepolia } from "wagmi/chains";
import {
  createPublicClient,
  createWalletClient,
  type Hex,
  http as viemHttp,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { LOCAL_DEV_ACCOUNTS } from "./devAccounts";

export const LOCAL_RPC_URL =
  process.env.NEXT_PUBLIC_LOCAL_RPC_URL ?? "http://127.0.0.1:8545";

export const localChain = {
  ...hardhat,
  name: "Localhost 8545",
  rpcUrls: {
    default: { http: [LOCAL_RPC_URL] },
  },
} as const;

const STORAGE_ACCOUNT_KEY = "crowdfund:local-dev-account-idx";
const STORAGE_CONNECTED_KEY = "crowdfund:local-dev-connected";

function getStoredAccountIndex(): number {
  if (typeof window === "undefined") return 0;
  const raw = Number(window.localStorage.getItem(STORAGE_ACCOUNT_KEY) ?? "0");
  return Number.isInteger(raw) && raw >= 0 && raw < LOCAL_DEV_ACCOUNTS.length
    ? raw
    : 0;
}

// Global helper so UI can switch between prefunded local test accounts (Owner / Alice / Bob)
const accountListeners = new Set<(address: `0x${string}`) => void>();

export function setLocalDevAccountIndex(index: number) {
  if (index < 0 || index >= LOCAL_DEV_ACCOUNTS.length) return;
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_ACCOUNT_KEY, String(index));
  }
  const addr = LOCAL_DEV_ACCOUNTS[index].address;
  for (const listener of accountListeners) {
    listener(addr);
  }
}

export function getLocalDevAccountIndex(): number {
  return getStoredAccountIndex();
}

function localDevConnector() {
  type Provider = {
    request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
    on: (event: string, listener: (...args: unknown[]) => void) => void;
    removeListener: (
      event: string,
      listener: (...args: unknown[]) => void
    ) => void;
  };

  let cachedProvider: Provider | null = null;

  const getAccount = () =>
    privateKeyToAccount(LOCAL_DEV_ACCOUNTS[getStoredAccountIndex()].privateKey);

  return createConnector<Provider>((config) => {
    const onAccountChange = (address: `0x${string}`) => {
      config.emitter.emit("change", { accounts: [address] });
    };

    const createEip1193Provider = (): Provider => {
      const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
      const rpcTransport = viemHttp(LOCAL_RPC_URL);
      const publicClient = createPublicClient({
        chain: localChain,
        transport: rpcTransport,
      });

      return {
        async request({ method, params = [] }) {
          const account = getAccount();
          const walletClient = createWalletClient({
            account,
            chain: localChain,
            transport: rpcTransport,
          });

          if (
            method === "eth_accounts" ||
            method === "eth_requestAccounts"
          ) {
            return [account.address];
          }
          if (method === "eth_chainId") {
            return `0x${localChain.id.toString(16)}`;
          }
          if (method === "wallet_switchEthereumChain") {
            return null;
          }
          if (method === "eth_sendTransaction") {
            const tx = (params[0] ?? {}) as {
              to?: `0x${string}`;
              data?: Hex;
              value?: Hex;
              gas?: Hex;
            };
            return walletClient.sendTransaction({
              account,
              chain: localChain,
              to: tx.to,
              data: tx.data,
              value: tx.value ? BigInt(tx.value) : undefined,
              gas: tx.gas ? BigInt(tx.gas) : undefined,
            });
          }
          if (method === "personal_sign") {
            const [messageHex] = params as [Hex];
            return account.signMessage({ message: { raw: messageHex } });
          }

          return publicClient.request({
            method: method as never,
            params: params as never,
          });
        },
        on(event, listener) {
          if (!listeners.has(event)) listeners.set(event, new Set());
          listeners.get(event)!.add(listener);
        },
        removeListener(event, listener) {
          listeners.get(event)?.delete(listener);
        },
      };
    };

    return {
      id: "local-dev",
      name: "Local Dev Wallet (10,000 ETH)",
      type: "localDev",
      async setup() {
        accountListeners.add(onAccountChange);
      },
      async connect() {
        accountListeners.add(onAccountChange);
        if (typeof window !== "undefined") {
          window.localStorage.setItem(STORAGE_CONNECTED_KEY, "true");
        }
        const address = getAccount().address;
        return {
          accounts: [address] as readonly `0x${string}`[],
          chainId: localChain.id,
        } as never;
      },
      async disconnect() {
        accountListeners.delete(onAccountChange);
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(STORAGE_CONNECTED_KEY);
        }
      },
      async getAccounts() {
        return [getAccount().address];
      },
      async getChainId() {
        return localChain.id;
      },
      async getProvider() {
        if (!cachedProvider) {
          cachedProvider = createEip1193Provider();
        }
        return cachedProvider;
      },
      async isAuthorized() {
        if (typeof window === "undefined") return false;
        return window.localStorage.getItem(STORAGE_CONNECTED_KEY) === "true";
      },
      async switchChain({ chainId }) {
        const chain = config.chains.find((c) => c.id === chainId);
        if (!chain) throw new Error(`Chain ${chainId} not configured`);
        config.emitter.emit("change", { chainId: chain.id });
        return chain;
      },
      onAccountsChanged(accounts) {
        if (accounts.length === 0) config.emitter.emit("disconnect");
        else
          config.emitter.emit("change", {
            accounts: accounts as `0x${string}`[],
          });
      },
      onChainChanged(chain) {
        config.emitter.emit("change", { chainId: Number(chain) });
      },
      onDisconnect() {
        config.emitter.emit("disconnect");
      },
    };
  });
}

export const wagmiConfig = createConfig({
  chains: [localChain, sepolia, mainnet],
  connectors: [localDevConnector(), injected()],
  transports: {
    [localChain.id]: http(LOCAL_RPC_URL),
    [sepolia.id]: http(),
    [mainnet.id]: http(),
  },
  ssr: true,
});
