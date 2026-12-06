import { Layers } from "lucide-react";
import { CampaignDashboard } from "@/components/CampaignDashboard";
import { WalletBar } from "@/components/WalletBar";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#0b0e14] text-slate-100">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0b0e14]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-white">
                CrowdFund DApp
              </div>
              <div className="text-[11px] text-slate-400">
                Powered by CrowdFunding.sol · wagmi + viem
              </div>
            </div>
          </div>

          <WalletBar />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <CampaignDashboard />
      </main>
    </div>
  );
}
