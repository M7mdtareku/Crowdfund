"use client";

import { useEffect, useState } from "react";
import {
  useAccount,
  useBalance,
  useChainId,
  useConnect,
  useDisconnect,
  useSwitchChain,
} from "wagmi";
import { ChevronDown, LogOut, Terminal, Wallet } from "lucide-react";
import { LOCAL_DEV_ACCOUNTS } from "@/lib/devAccounts";
import { formatEth, shortenAddress } from "@/lib/format";
import {
  getLocalDevAccountIndex,
  localChain,
  setLocalDevAccountIndex,
} from "@/lib/wagmi";
import { mainnet, sepolia } from "wagmi/chains";

const CHAINS = [
  { id: localChain.id, label: "Localhost 8545" },
  { id: sepolia.id, label: "Sepolia" },
  { id: mainnet.id, label: "Ethereum" },
];

export function WalletBar() {
  const { address, connector, isConnected } = useAccount();
  const chainId = useChainId();
  const { connectors, connect, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();
  const { data: balance } = useBalance({ address });

  const [mounted, setMounted] = useState(false);
  const [devAccountIdx, setDevAccountIdx] = useState(0);
  const [showDevMenu, setShowDevMenu] = useState(false);

  useEffect(() => {
    setMounted(true);
    setDevAccountIdx(getLocalDevAccountIndex());
  }, []);

  const isLocalConnector = connector?.id === "local-dev";

  const handleSelectDevAccount = (idx: number) => {
    setDevAccountIdx(idx);
    setLocalDevAccountIndex(idx);
    setShowDevMenu(false);
  };

  if (!mounted) {
    return (
      <div className="flex items-center gap-3">
        <div className="h-9 w-36 animate-pulse rounded-lg bg-white/5" />
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <div className="relative">
        <select
          aria-label="Select network"
          value={chainId}
          onChange={(e) => switchChain({ chainId: Number(e.target.value) })}
          className="h-9 cursor-pointer appearance-none rounded-lg border border-white/10 bg-[#181f2e] pl-3 pr-8 text-xs font-medium text-slate-200 outline-none transition hover:border-white/20 focus:border-emerald-500/60"
        >
          {CHAINS.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label} ({c.id})
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-slate-400" />
      </div>

      {!isConnected ? (
        <div className="flex flex-wrap items-center gap-2">
          {connectors.map((c) => (
            <button
              key={c.uid}
              type="button"
              disabled={isPending}
              onClick={() => connect({ connector: c })}
              className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition disabled:opacity-50 ${
                c.id === "local-dev"
                  ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                  : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
              }`}
            >
              {c.id === "local-dev" ? (
                <Terminal className="h-3.5 w-3.5" />
              ) : (
                <Wallet className="h-3.5 w-3.5" />
              )}
              {c.id === "local-dev" ? "Local Dev Wallet" : c.name}
            </button>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          {isLocalConnector && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowDevMenu((v) => !v)}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20"
              >
                <Terminal className="h-3.5 w-3.5 text-amber-400" />
                <span>{LOCAL_DEV_ACCOUNTS[devAccountIdx]?.label}</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {showDevMenu && (
                <div className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-white/10 bg-[#121722] p-1.5 shadow-2xl">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Switch Local Test Account
                  </div>
                  {LOCAL_DEV_ACCOUNTS.map((acc, idx) => (
                    <button
                      key={acc.address}
                      type="button"
                      onClick={() => handleSelectDevAccount(idx)}
                      className={`flex w-full cursor-pointer flex-col rounded-lg px-2.5 py-2 text-left transition ${
                        idx === devAccountIdx
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "text-slate-200 hover:bg-white/5"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>{acc.label}</span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {shortenAddress(acc.address)}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400">
                        {acc.role}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="flex h-9 items-center gap-2.5 rounded-lg border border-white/10 bg-[#181f2e] px-3 text-xs">
            <span className="font-semibold tabular-nums text-emerald-400">
              {balance ? `${formatEth(balance.value, 3)} ETH` : "—"}
            </span>
            <span className="h-3.5 w-px bg-white/10" />
            <span className="font-mono text-slate-200">
              {shortenAddress(address)}
            </span>
          </div>

          <button
            type="button"
            title="Disconnect wallet"
            onClick={() => disconnect()}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#181f2e] text-slate-400 transition hover:border-red-500/40 hover:text-red-400"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
