import { formatEther } from "viem";

export function shortenAddress(address?: string): string {
  if (!address) return "";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export function formatEth(wei?: bigint, maxDecimals = 4): string {
  if (wei === undefined) return "0";
  const str = formatEther(wei);
  const [intPart, fracPart] = str.split(".");
  if (!fracPart) return intPart;
  const trimmed = fracPart.slice(0, maxDecimals).replace(/0+$/, "");
  return trimmed ? `${intPart}.${trimmed}` : intPart;
}

export function formatDuration(totalSeconds: number): string {
  if (totalSeconds <= 0) return "0s";
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = Math.floor(totalSeconds % 60);

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (seconds > 0 && days === 0) parts.push(`${seconds}s`);
  return parts.join(" ") || "0s";
}

export function parseContractError(err: unknown): string {
  if (!err) return "Unknown error";
  const anyErr = err as {
    shortMessage?: string;
    message?: string;
    cause?: { reason?: string; shortMessage?: string };
  };
  if (anyErr.cause?.reason) return anyErr.cause.reason;
  if (anyErr.shortMessage) return anyErr.shortMessage;
  if (anyErr.message) {
    const match = anyErr.message.match(/reverted with reason string '([^']+)'/);
    if (match) return match[1];
    if (anyErr.message.includes("User rejected")) {
      return "Transaction rejected by user";
    }
    return anyErr.message.slice(0, 180);
  }
  return "Transaction failed";
}
