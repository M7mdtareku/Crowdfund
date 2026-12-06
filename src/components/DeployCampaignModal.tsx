"use client";

import { useState } from "react";
import { Loader2, Rocket, X } from "lucide-react";
import { parseEther } from "viem";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { CROWDFUNDING_ABI, CROWDFUNDING_BYTECODE } from "@/lib/contract";
import { parseContractError } from "@/lib/format";

interface DeployCampaignModalProps {
  open: boolean;
  onClose: () => void;
  onDeployed: (address: `0x${string}`, name: string) => void;
}

const DURATION_PRESETS = [
  { label: "2 mins", seconds: 120 },
  { label: "1 hour", seconds: 3600 },
  { label: "1 day", seconds: 86400 },
  { label: "7 days", seconds: 604800 },
];

export function DeployCampaignModal({
  open,
  onClose,
  onDeployed,
}: DeployCampaignModalProps) {
  const { isConnected } = useAccount();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();

  const [name, setName] = useState("");
  const [goalEth, setGoalEth] = useState("2");
  const [durationSeconds, setDurationSeconds] = useState("3600");
  const [status, setStatus] = useState<"idle" | "signing" | "confirming">("idle");
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isConnected || !walletClient || !publicClient) {
      setError("Connect a wallet first to deploy a campaign.");
      return;
    }

    const trimmedName = name.trim();
    const parsedDuration = Number(durationSeconds);
    if (!trimmedName) {
      setError("Campaign name is required.");
      return;
    }
    if (!goalEth || Number(goalEth) <= 0) {
      setError("Funding goal must be greater than 0 ETH.");
      return;
    }
    if (!Number.isInteger(parsedDuration) || parsedDuration <= 0) {
      setError("Duration must be a positive integer in seconds.");
      return;
    }

    try {
      setStatus("signing");
      const hash = await walletClient.deployContract({
        abi: CROWDFUNDING_ABI,
        bytecode: CROWDFUNDING_BYTECODE,
        args: [trimmedName, parseEther(goalEth), BigInt(parsedDuration)],
      });

      setStatus("confirming");
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (!receipt.contractAddress) {
        throw new Error("Deployment succeeded but no contract address returned.");
      }

      onDeployed(receipt.contractAddress, trimmedName);
      setName("");
      setStatus("idle");
      onClose();
    } catch (err) {
      setError(parseContractError(err));
      setStatus("idle");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121722] p-6 shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Rocket className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                Deploy New Campaign
              </h2>
              <p className="text-xs text-slate-400">
                Deploys a fresh CrowdFunding contract from your wallet
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Campaign Name
            </label>
            <input
              type="text"
              placeholder="e.g. Community Solar Microgrid"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0b0e14] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-emerald-500/60"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Funding Goal (ETH)
            </label>
            <input
              type="number"
              step="any"
              min="0.0001"
              value={goalEth}
              onChange={(e) => setGoalEth(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0b0e14] px-3.5 py-2.5 text-sm tabular-nums text-white outline-none focus:border-emerald-500/60"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Duration (seconds)
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {DURATION_PRESETS.map((preset) => (
                <button
                  key={preset.seconds}
                  type="button"
                  onClick={() => setDurationSeconds(String(preset.seconds))}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    Number(durationSeconds) === preset.seconds
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                      : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <input
              type="number"
              min="1"
              step="1"
              value={durationSeconds}
              onChange={(e) => setDurationSeconds(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0b0e14] px-3.5 py-2.5 text-sm tabular-nums text-white outline-none focus:border-emerald-500/60"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-white/10 px-4 py-2.5 text-xs font-semibold text-slate-300 transition hover:bg-white/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={status !== "idle"}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {status !== "idle" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {status === "signing"
                ? "Confirm in Wallet..."
                : status === "confirming"
                  ? "Deploying..."
                  : "Deploy Contract"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
