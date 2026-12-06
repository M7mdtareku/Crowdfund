"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  FastForward,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import { getAddress, isAddress, parseEther } from "viem";
import {
  useAccount,
  useBalance,
  useBlock,
  useChainId,
  usePublicClient,
  useReadContract,
  useReadContracts,
  useWaitForTransactionReceipt,
  useWatchContractEvent,
  useWriteContract,
} from "wagmi";
import { CROWDFUNDING_ABI } from "@/lib/contract";
import deployments from "@/lib/deployments.json";
import {
  formatDuration,
  formatEth,
  parseContractError,
  shortenAddress,
} from "@/lib/format";
import { LOCAL_RPC_URL, localChain } from "@/lib/wagmi";
import { DeployCampaignModal } from "./DeployCampaignModal";

interface ActivityEvent {
  id: string;
  type: "Contributed" | "Withdrawn";
  actor: `0x${string}`;
  amount: bigint;
  totalAfter?: bigint;
  blockNumber: bigint;
  txHash: `0x${string}`;
}

interface SavedCampaign {
  address: `0x${string}`;
  label?: string;
}

const ETH_PRESETS = ["0.1", "0.5", "1", "2.5", "5"];

export function CampaignDashboard() {
  const { address: userAddress, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const isLocalChain = chainId === localChain.id;

  const [runtimeDeployments, setRuntimeDeployments] = useState<
    Record<string, { address?: string; name?: string }>
  >(deployments as Record<string, { address?: string; name?: string }>);

  useEffect(() => {
    fetch("/api/deployments")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data === "object") {
          setRuntimeDeployments(data);
        }
      })
      .catch(() => {});
  }, [chainId]);

  const defaultDeployment = runtimeDeployments[String(chainId)];

  const [activeAddress, setActiveAddress] = useState<`0x${string}` | undefined>(
    undefined
  );
  const [savedCampaigns, setSavedCampaigns] = useState<SavedCampaign[]>([]);
  const [customAddressInput, setCustomAddressInput] = useState("");
  const [addressError, setAddressError] = useState<string | null>(null);
  const [deployModalOpen, setDeployModalOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  // Contribution form
  const [contributeAmount, setContributeAmount] = useState("0.5");
  const [contributeError, setContributeError] = useState<string | null>(null);

  // Withdraw state
  const [withdrawError, setWithdrawError] = useState<string | null>(null);

  // Contributor lookup
  const [lookupInput, setLookupInput] = useState("");
  const [lookupAddress, setLookupAddress] = useState<`0x${string}` | undefined>(
    undefined
  );

  // Local dev time travel
  const [timeTravelling, setTimeTravelling] = useState(false);
  const [localNodeOnline, setLocalNodeOnline] = useState<boolean | null>(null);

  // Activity logs
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);

  // Load saved campaigns & default deployment for current chainId
  useEffect(() => {
    const storageKey = `crowdfund:campaigns:${chainId}`;
    let stored: SavedCampaign[] = [];
    if (typeof window !== "undefined") {
      try {
        stored = JSON.parse(window.localStorage.getItem(storageKey) ?? "[]");
      } catch {
        stored = [];
      }
    }

    const envAddress = process.env.NEXT_PUBLIC_CONTRACT_ADDRESS;
    const defaultAddr =
      envAddress && isAddress(envAddress)
        ? getAddress(envAddress)
        : defaultDeployment?.address && isAddress(defaultDeployment.address)
          ? getAddress(defaultDeployment.address)
          : undefined;

    const merged = [...stored];
    if (
      defaultAddr &&
      !merged.some(
        (c) => c.address.toLowerCase() === defaultAddr.toLowerCase()
      )
    ) {
      merged.unshift({
        address: defaultAddr,
        label: defaultDeployment?.name || "Default Deployment",
      });
    }

    setSavedCampaigns(merged);
    setActiveAddress(merged[0]?.address);
  }, [chainId, defaultDeployment?.address, defaultDeployment?.name]);

  const persistCampaign = useCallback(
    (addr: `0x${string}`, label?: string) => {
      const normalized = getAddress(addr);
      setSavedCampaigns((prev) => {
        const filtered = prev.filter(
          (c) => c.address.toLowerCase() !== normalized.toLowerCase()
        );
        const next = [{ address: normalized, label }, ...filtered];
        if (typeof window !== "undefined") {
          window.localStorage.setItem(
            `crowdfund:campaigns:${chainId}`,
            JSON.stringify(next)
          );
        }
        return next;
      });
      setActiveAddress(normalized);
    },
    [chainId]
  );

  // Check if local node is reachable when on 31337
  useEffect(() => {
    if (!isLocalChain || !publicClient) {
      setLocalNodeOnline(null);
      return;
    }
    let cancelled = false;
    publicClient
      .getBlockNumber()
      .then(() => {
        if (!cancelled) setLocalNodeOnline(true);
      })
      .catch(() => {
        if (!cancelled) setLocalNodeOnline(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isLocalChain, publicClient]);

  // Read all CrowdFunding contract state in one multicall batch
  const contractConfig = activeAddress
    ? { address: activeAddress, abi: CROWDFUNDING_ABI }
    : undefined;

  const {
    data: reads,
    isLoading: isReadingContract,
    isError: isReadError,
    refetch: refetchContract,
  } = useReadContracts({
    contracts: contractConfig
      ? [
          { ...contractConfig, functionName: "name" },
          { ...contractConfig, functionName: "goal" },
          { ...contractConfig, functionName: "duration" },
          { ...contractConfig, functionName: "startTime" },
          { ...contractConfig, functionName: "deadline" },
          { ...contractConfig, functionName: "owner" },
          { ...contractConfig, functionName: "totalContributions" },
          { ...contractConfig, functionName: "goalReached" },
          { ...contractConfig, functionName: "ended" },
        ]
      : [],
    query: {
      enabled: Boolean(activeAddress),
      refetchInterval: 4000,
    },
  });

  const { data: contractBalance, refetch: refetchBalance } = useBalance({
    address: activeAddress,
    query: { enabled: Boolean(activeAddress), refetchInterval: 4000 },
  });

  const { data: userContribution, refetch: refetchUserContribution } =
    useReadContract({
      address: activeAddress,
      abi: CROWDFUNDING_ABI,
      functionName: "getContribute",
      args: userAddress ? [userAddress] : undefined,
      query: {
        enabled: Boolean(activeAddress && userAddress),
        refetchInterval: 4000,
      },
    });

  const { data: lookupContribution } = useReadContract({
    address: activeAddress,
    abi: CROWDFUNDING_ABI,
    functionName: "getContribute",
    args: lookupAddress ? [lookupAddress] : undefined,
    query: { enabled: Boolean(activeAddress && lookupAddress) },
  });

  const { data: latestBlock, refetch: refetchBlock } = useBlock({
    query: { refetchInterval: 4000 },
  });

  const campaign = useMemo(() => {
    if (
      !reads ||
      reads.length < 9 ||
      reads.some((r) => !r || r.status !== "success")
    ) {
      return null;
    }
    const name = reads[0]!.result as string;
    const goal = reads[1]!.result as bigint;
    const duration = reads[2]!.result as bigint;
    const startTime = reads[3]!.result as bigint;
    const deadline = reads[4]!.result as bigint;
    const owner = reads[5]!.result as `0x${string}`;
    const totalContributions = reads[6]!.result as bigint;
    const goalReached = reads[7]!.result as boolean;
    const ended = reads[8]!.result as boolean;

    const progressPct =
      goal > 0n
        ? Math.min(100, Number((totalContributions * 10000n) / goal) / 100)
        : 0;

    return {
      name,
      goal,
      duration,
      startTime,
      deadline,
      owner,
      totalContributions,
      goalReached,
      ended,
      progressPct,
    };
  }, [reads]);

  // Wall-clock synced countdown anchored to latest block timestamp
  const [nowSeconds, setNowSeconds] = useState<number>(() =>
    Math.floor(Date.now() / 1000)
  );
  useEffect(() => {
    if (latestBlock?.timestamp) {
      setNowSeconds(Number(latestBlock.timestamp));
    }
  }, [latestBlock?.timestamp]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const secondsRemaining = campaign
    ? Math.max(0, Number(campaign.deadline) - nowSeconds)
    : 0;

  // Fetch historical logs
  const loadEvents = useCallback(async () => {
    if (!publicClient || !activeAddress) {
      setEvents([]);
      return;
    }
    setLoadingEvents(true);
    try {
      const [contribLogs, withdrawLogs] = await Promise.all([
        publicClient.getContractEvents({
          address: activeAddress,
          abi: CROWDFUNDING_ABI,
          eventName: "Contributed",
          fromBlock: 0n,
        }),
        publicClient.getContractEvents({
          address: activeAddress,
          abi: CROWDFUNDING_ABI,
          eventName: "Withdrawn",
          fromBlock: 0n,
        }),
      ]);

      const merged: ActivityEvent[] = [
        ...contribLogs.map((log) => ({
          id: `${log.transactionHash}-${log.logIndex}`,
          type: "Contributed" as const,
          actor: log.args.contributor!,
          amount: log.args.amount!,
          totalAfter: log.args.totalContributions,
          blockNumber: log.blockNumber,
          txHash: log.transactionHash,
        })),
        ...withdrawLogs.map((log) => ({
          id: `${log.transactionHash}-${log.logIndex}`,
          type: "Withdrawn" as const,
          actor: log.args.owner!,
          amount: log.args.amount!,
          blockNumber: log.blockNumber,
          txHash: log.transactionHash,
        })),
      ].sort((a, b) => Number(b.blockNumber - a.blockNumber));

      setEvents(merged);
    } catch {
      // Ignore transient RPC errors when node isn't running
    } finally {
      setLoadingEvents(false);
    }
  }, [publicClient, activeAddress]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const refreshAll = useCallback(() => {
    refetchContract();
    refetchBalance();
    refetchUserContribution();
    refetchBlock();
    loadEvents();
  }, [
    refetchContract,
    refetchBalance,
    refetchUserContribution,
    refetchBlock,
    loadEvents,
  ]);

  // Live event listeners
  useWatchContractEvent({
    address: activeAddress,
    abi: CROWDFUNDING_ABI,
    eventName: "Contributed",
    enabled: Boolean(activeAddress),
    onLogs: () => refreshAll(),
  });

  useWatchContractEvent({
    address: activeAddress,
    abi: CROWDFUNDING_ABI,
    eventName: "Withdrawn",
    enabled: Boolean(activeAddress),
    onLogs: () => refreshAll(),
  });

  // Contribute transaction
  const {
    data: contributeHash,
    writeContract: writeContribute,
    isPending: isContributeSigning,
    reset: resetContribute,
  } = useWriteContract();

  const {
    isLoading: isContributeConfirming,
    isSuccess: isContributeConfirmed,
  } = useWaitForTransactionReceipt({ hash: contributeHash });

  useEffect(() => {
    if (isContributeConfirmed) {
      refreshAll();
    }
  }, [isContributeConfirmed, refreshAll]);

  const handleContribute = (e: React.FormEvent) => {
    e.preventDefault();
    setContributeError(null);
    resetContribute();
    if (!activeAddress) return;
    if (!contributeAmount || Number(contributeAmount) <= 0) {
      setContributeError("Enter an amount greater than 0 ETH.");
      return;
    }
    try {
      writeContribute(
        {
          address: activeAddress,
          abi: CROWDFUNDING_ABI,
          functionName: "contribute",
          value: parseEther(contributeAmount),
        },
        {
          onError: (err) => setContributeError(parseContractError(err)),
        }
      );
    } catch (err) {
      setContributeError(parseContractError(err));
    }
  };

  // Withdraw transaction
  const {
    data: withdrawHash,
    writeContract: writeWithdraw,
    isPending: isWithdrawSigning,
    reset: resetWithdraw,
  } = useWriteContract();

  const {
    isLoading: isWithdrawConfirming,
    isSuccess: isWithdrawConfirmed,
  } = useWaitForTransactionReceipt({ hash: withdrawHash });

  useEffect(() => {
    if (isWithdrawConfirmed) {
      refreshAll();
    }
  }, [isWithdrawConfirmed, refreshAll]);

  const handleWithdraw = () => {
    setWithdrawError(null);
    resetWithdraw();
    if (!activeAddress) return;
    writeWithdraw(
      {
        address: activeAddress,
        abi: CROWDFUNDING_ABI,
        functionName: "withdraw",
      },
      {
        onError: (err) => setWithdrawError(parseContractError(err)),
      }
    );
  };

  // Local dev fast-forward time helper
  const handleAdvanceTime = async (seconds: number) => {
    if (!isLocalChain || seconds <= 0) return;
    setTimeTravelling(true);
    try {
      await fetch(LOCAL_RPC_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: Date.now(),
          method: "evm_increaseTime",
          params: [seconds],
        }),
      });
      await fetch(LOCAL_RPC_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: Date.now() + 1,
          method: "evm_mine",
          params: [],
        }),
      });
      refreshAll();
    } finally {
      setTimeTravelling(false);
    }
  };

  const handleLoadAddress = (e: React.FormEvent) => {
    e.preventDefault();
    setAddressError(null);
    const trimmed = customAddressInput.trim();
    if (!isAddress(trimmed)) {
      setAddressError("Please enter a valid 0x Ethereum contract address.");
      return;
    }
    persistCampaign(getAddress(trimmed), "Custom Campaign");
    setCustomAddressInput("");
  };

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = lookupInput.trim();
    if (isAddress(trimmed)) {
      setLookupAddress(getAddress(trimmed));
    }
  };

  const copyAddress = () => {
    if (!activeAddress) return;
    navigator.clipboard.writeText(activeAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const isOwner = Boolean(
    userAddress &&
      campaign?.owner &&
      userAddress.toLowerCase() === campaign.owner.toLowerCase()
  );

  const hasWithdrawableBalance = (contractBalance?.value ?? 0n) > 0n;
  const alreadyWithdrawn = Boolean(
    campaign &&
      campaign.ended &&
      campaign.goalReached &&
      contractBalance !== undefined &&
      contractBalance.value === 0n &&
      campaign.totalContributions > 0n
  );

  const canWithdraw = Boolean(
    isConnected &&
      isOwner &&
      campaign?.ended &&
      campaign?.goalReached &&
      hasWithdrawableBalance
  );

  return (
    <div className="space-y-6">
      {/* Campaign Selector + Deploy Bar */}
      <section className="rounded-2xl border border-white/10 bg-[#121722] p-4 sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Campaigns
            </span>
            {savedCampaigns.map((c) => {
              const selected =
                activeAddress?.toLowerCase() === c.address.toLowerCase();
              return (
                <button
                  key={c.address}
                  type="button"
                  onClick={() => setActiveAddress(c.address)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                    selected
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                      : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  <span>{c.label ?? shortenAddress(c.address)}</span>
                  <span className="font-mono text-[10px] opacity-70">
                    {shortenAddress(c.address)}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={handleLoadAddress} className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="Load contract 0x..."
                value={customAddressInput}
                onChange={(e) => setCustomAddressInput(e.target.value)}
                className="h-9 w-48 rounded-lg border border-white/10 bg-[#0b0e14] px-3 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/60 sm:w-56"
              />
              <button
                type="submit"
                className="h-9 cursor-pointer rounded-lg border border-white/10 bg-white/5 px-3 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
              >
                Load
              </button>
            </form>

            <button
              type="button"
              onClick={() => setDeployModalOpen(true)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Deploy New Campaign
            </button>
          </div>
        </div>
        {addressError && (
          <p className="mt-2 text-xs text-red-400">{addressError}</p>
        )}
      </section>

      {/* Local Node Offline Warning */}
      {isLocalChain && localNodeOnline === false && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold">
              Local blockchain (http://127.0.0.1:8545) is not running
            </p>
            <p className="mt-1 text-amber-200/80">
              Start the local node in a terminal with{" "}
              <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono">
                bun run node
              </code>{" "}
              (or switch networks above to Sepolia / Ethereum).
            </p>
          </div>
        </div>
      )}

      {/* No Contract Selected / Read Error */}
      {!activeAddress ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#121722] p-10 text-center">
          <Sparkles className="mx-auto mb-3 h-8 w-8 text-emerald-400" />
          <h2 className="text-lg font-semibold text-white">
            No CrowdFunding Contract Loaded
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-400">
            Deploy a brand-new campaign from your wallet or paste an existing
            deployed <code className="text-slate-200">CrowdFunding</code>{" "}
            contract address above.
          </p>
          <button
            type="button"
            onClick={() => setDeployModalOpen(true)}
            className="mt-5 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <Plus className="h-4 w-4" />
            Deploy First Campaign
          </button>
        </div>
      ) : isReadingContract && !campaign ? (
        <div className="flex items-center justify-center rounded-2xl border border-white/10 bg-[#121722] p-12 text-sm text-slate-400">
          <Loader2 className="mr-2.5 h-4 w-4 animate-spin text-emerald-400" />
          Loading on-chain campaign state...
        </div>
      ) : !campaign || isReadError ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-xs text-red-200">
          <p className="font-semibold">
            Could not read CrowdFunding contract at {activeAddress}
          </p>
          <p className="mt-1 text-red-200/80">
            Verify that the local node is running (if on Localhost 8545) and
            that the address is a deployed CrowdFunding contract on chain{" "}
            {chainId}.
          </p>
        </div>
      ) : (
        <>
          {/* Hero Campaign Overview */}
          <section className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#141b29] to-[#101520] p-6 shadow-xl">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  {alreadyWithdrawn ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
                      <CheckCircle2 className="h-3 w-3" />
                      Funds Withdrawn
                    </span>
                  ) : campaign.ended ? (
                    campaign.goalReached ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Ended · Goal Reached
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300">
                        <Clock className="h-3 w-3" />
                        Ended · Goal Missed
                      </span>
                    )
                  ) : campaign.goalReached ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                      <Sparkles className="h-3 w-3" />
                      Live · Goal Reached
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                      Active Campaign
                    </span>
                  )}

                  {isOwner && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                      <ShieldCheck className="h-3 w-3" />
                      You are Owner
                    </span>
                  )}
                </div>

                <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  {campaign.name}
                </h1>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                  <button
                    type="button"
                    onClick={copyAddress}
                    className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-slate-300 transition hover:text-emerald-300"
                  >
                    <span>Contract: {shortenAddress(activeAddress)}</span>
                    {copied ? (
                      <Check className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                  <span className="font-mono">
                    Owner: {shortenAddress(campaign.owner)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={refreshAll}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 self-start rounded-lg border border-white/10 bg-white/5 px-3 text-xs font-medium text-slate-300 transition hover:bg-white/10"
              >
                <RefreshCw className="h-3 w-3" />
                Refresh
              </button>
            </div>

            {/* Funding Progress */}
            <div className="mt-6">
              <div className="mb-2 flex items-baseline justify-between">
                <div>
                  <span className="text-3xl font-bold tabular-nums text-white">
                    {formatEth(campaign.totalContributions, 4)} ETH
                  </span>
                  <span className="ml-2 text-xs text-slate-400">
                    raised of {formatEth(campaign.goal, 4)} ETH goal
                  </span>
                </div>
                <span className="text-sm font-semibold tabular-nums text-emerald-400">
                  {campaign.progressPct.toFixed(1)}%
                </span>
              </div>

              <div className="h-3 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
                  style={{ width: `${campaign.progressPct}%` }}
                />
              </div>
            </div>

            {/* Key Metrics Row */}
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-black/25 p-3.5">
                <div className="text-[11px] font-medium text-slate-400">
                  Time Remaining
                </div>
                <div className="mt-1 text-base font-semibold tabular-nums text-white">
                  {campaign.ended
                    ? "Ended"
                    : formatDuration(secondsRemaining)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  Duration: {formatDuration(Number(campaign.duration))}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-black/25 p-3.5">
                <div className="text-[11px] font-medium text-slate-400">
                  Contract Balance
                </div>
                <div className="mt-1 text-base font-semibold tabular-nums text-white">
                  {contractBalance
                    ? `${formatEth(contractBalance.value, 4)} ETH`
                    : "—"}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  {alreadyWithdrawn ? "Withdrawn by owner" : "Held in escrow"}
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-black/25 p-3.5">
                <div className="text-[11px] font-medium text-slate-400">
                  Your Contribution
                </div>
                <div className="mt-1 text-base font-semibold tabular-nums text-emerald-400">
                  {isConnected
                    ? `${formatEth(userContribution ?? 0n, 4)} ETH`
                    : "Connect wallet"}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  Via getContribute()
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-black/25 p-3.5">
                <div className="text-[11px] font-medium text-slate-400">
                  Deadline (UTC)
                </div>
                <div className="mt-1 text-sm font-semibold tabular-nums text-white">
                  {new Date(Number(campaign.deadline) * 1000).toLocaleString()}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  Block #{latestBlock?.number?.toString() ?? "—"}
                </div>
              </div>
            </div>
          </section>

          {/* Local Dev Time-Travel Controls */}
          {isLocalChain && (
            <section className="flex flex-col gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5 text-xs">
                <Clock className="h-4 w-4 text-amber-400" />
                <div>
                  <span className="font-semibold text-amber-200">
                    Local Dev Time Controls
                  </span>
                  <span className="ml-2 text-amber-200/75">
                    Fast-forward chain clock to test deadline & owner withdrawal
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={timeTravelling}
                  onClick={() => handleAdvanceTime(300)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50"
                >
                  <FastForward className="h-3 w-3" />
                  +5m
                </button>
                <button
                  type="button"
                  disabled={timeTravelling}
                  onClick={() => handleAdvanceTime(3600)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50"
                >
                  <FastForward className="h-3 w-3" />
                  +1h
                </button>
                <button
                  type="button"
                  disabled={timeTravelling}
                  onClick={() => handleAdvanceTime(86400)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50"
                >
                  <FastForward className="h-3 w-3" />
                  +1d
                </button>
                {!campaign.ended && (
                  <button
                    type="button"
                    disabled={timeTravelling}
                    onClick={() => handleAdvanceTime(secondsRemaining + 5)}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-amber-500 px-3 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                  >
                    <FastForward className="h-3 w-3" />
                    Jump Past Deadline
                  </button>
                )}
              </div>
            </section>
          )}

          {/* Action Cards Grid */}
          <section className="grid gap-6 lg:grid-cols-2">
            {/* Contribute Card */}
            <div className="rounded-2xl border border-white/10 bg-[#121722] p-6">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                  <Coins className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Back This Campaign
                  </h2>
                  <p className="text-xs text-slate-400">
                    Calls <code className="text-slate-300">contribute()</code>{" "}
                    with ETH before the deadline
                  </p>
                </div>
              </div>

              <form onSubmit={handleContribute} className="mt-5 space-y-4">
                <div>
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-300">
                      Amount (ETH)
                    </span>
                    <div className="flex gap-1.5">
                      {ETH_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setContributeAmount(preset)}
                          className={`cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums transition ${
                            contributeAmount === preset
                              ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                              : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={contributeAmount}
                    onChange={(e) => setContributeAmount(e.target.value)}
                    disabled={campaign.ended}
                    className="w-full rounded-xl border border-white/10 bg-[#0b0e14] px-4 py-3 text-base font-semibold tabular-nums text-white outline-none focus:border-emerald-500/60 disabled:opacity-50"
                  />
                </div>

                {contributeError && (
                  <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                    {contributeError}
                  </div>
                )}

                {isContributeConfirmed && contributeHash && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Contribution confirmed! Tx:{" "}
                      <span className="font-mono">
                        {shortenAddress(contributeHash)}
                      </span>
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    !isConnected ||
                    campaign.ended ||
                    isContributeSigning ||
                    isContributeConfirming
                  }
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {(isContributeSigning || isContributeConfirming) && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  {!isConnected
                    ? "Connect Wallet to Contribute"
                    : campaign.ended
                      ? "Campaign Ended (Time is Over)"
                      : isContributeSigning
                        ? "Confirm in Wallet..."
                        : isContributeConfirming
                          ? "Confirming Transaction..."
                          : `Contribute ${contributeAmount || "0"} ETH`}
                </button>
              </form>
            </div>

            {/* Owner Withdrawal + Lookup Card */}
            <div className="flex flex-col justify-between gap-6 rounded-2xl border border-white/10 bg-[#121722] p-6">
              <div>
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                    <Wallet className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Owner Withdrawal
                    </h2>
                    <p className="text-xs text-slate-400">
                      Calls <code className="text-slate-300">withdraw()</code>{" "}
                      once ended & goal reached
                    </p>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                  <div
                    className={`rounded-xl border px-3 py-2 ${
                      campaign.ended
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-white/10 bg-black/20 text-slate-400"
                    }`}
                  >
                    1. Ended: {campaign.ended ? "Yes" : "No"}
                  </div>
                  <div
                    className={`rounded-xl border px-3 py-2 ${
                      campaign.goalReached
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-white/10 bg-black/20 text-slate-400"
                    }`}
                  >
                    2. Goal Met: {campaign.goalReached ? "Yes" : "No"}
                  </div>
                  <div
                    className={`rounded-xl border px-3 py-2 ${
                      isOwner
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-white/10 bg-black/20 text-slate-400"
                    }`}
                  >
                    3. Owner: {isOwner ? "Yes" : "No"}
                  </div>
                </div>

                {withdrawError && (
                  <div className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                    {withdrawError}
                  </div>
                )}

                {isWithdrawConfirmed && withdrawHash && (
                  <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      Withdrawal confirmed! Tx:{" "}
                      <span className="font-mono">
                        {shortenAddress(withdrawHash)}
                      </span>
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleWithdraw}
                  disabled={
                    !canWithdraw || isWithdrawSigning || isWithdrawConfirming
                  }
                  className="mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 px-4 py-2.5 text-sm font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {(isWithdrawSigning || isWithdrawConfirming) && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  {alreadyWithdrawn
                    ? "Funds Already Withdrawn"
                    : !isConnected
                      ? "Connect Owner Wallet to Withdraw"
                      : !isOwner
                        ? "Only Campaign Owner Can Withdraw"
                        : !campaign.ended
                          ? "Wait Until Campaign Ends"
                          : !campaign.goalReached
                            ? "Goal Not Reached Yet"
                            : isWithdrawSigning
                              ? "Confirm in Wallet..."
                              : isWithdrawConfirming
                                ? "Withdrawing..."
                                : `Withdraw ${formatEth(
                                    contractBalance?.value ?? 0n,
                                    4
                                  )} ETH`}
                </button>
              </div>

              {/* Contributor Lookup */}
              <div className="border-t border-white/10 pt-4">
                <div className="mb-2 text-xs font-medium text-slate-300">
                  Check Any Address Contribution (
                  <code className="text-slate-400">getContribute</code>)
                </div>
                <form onSubmit={handleLookup} className="flex gap-2">
                  <input
                    type="text"
                    placeholder="0x... address"
                    value={lookupInput}
                    onChange={(e) => setLookupInput(e.target.value)}
                    className="h-9 flex-1 rounded-lg border border-white/10 bg-[#0b0e14] px-3 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-500/60"
                  />
                  <button
                    type="submit"
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 text-xs font-medium text-slate-200 transition hover:bg-white/10"
                  >
                    <Search className="h-3.5 w-3.5" />
                    Check
                  </button>
                </form>
                {lookupAddress && (
                  <div className="mt-2 flex items-center justify-between rounded-lg bg-black/25 px-3 py-2 text-xs">
                    <span className="font-mono text-slate-400">
                      {shortenAddress(lookupAddress)}
                    </span>
                    <span className="font-semibold tabular-nums text-emerald-300">
                      {formatEth(lookupContribution ?? 0n, 4)} ETH
                    </span>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* On-Chain Activity Feed */}
          <section className="rounded-2xl border border-white/10 bg-[#121722] p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-white">
                  On-Chain Activity
                </h2>
                <p className="text-xs text-slate-400">
                  Live <code className="text-slate-300">Contributed</code> and{" "}
                  <code className="text-slate-300">Withdrawn</code> contract
                  events
                </p>
              </div>
              <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-xs tabular-nums text-slate-300">
                {events.length} {events.length === 1 ? "event" : "events"}
              </span>
            </div>

            {loadingEvents && events.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                Loading events...
              </div>
            ) : events.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 py-8 text-center text-xs text-slate-400">
                No contributions or withdrawals recorded on this contract yet.
              </div>
            ) : (
              <div className="divide-y divide-white/5">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          ev.type === "Contributed"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-sky-500/15 text-sky-300"
                        }`}
                      >
                        {ev.type}
                      </span>
                      <span className="font-mono text-slate-300">
                        {shortenAddress(ev.actor)}
                      </span>
                    </div>

                    <div className="flex items-center gap-4">
                      <span className="font-semibold tabular-nums text-white">
                        {formatEth(ev.amount, 4)} ETH
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        Block #{ev.blockNumber.toString()} ·{" "}
                        {shortenAddress(ev.txHash)}
                      </span>
                      {chainId === 11155111 && (
                        <a
                          href={`https://sepolia.etherscan.io/tx/${ev.txHash}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-slate-400 hover:text-emerald-300"
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <DeployCampaignModal
        open={deployModalOpen}
        onClose={() => setDeployModalOpen(false)}
        onDeployed={(addr, name) => persistCampaign(addr, name)}
      />
    </div>
  );
}
