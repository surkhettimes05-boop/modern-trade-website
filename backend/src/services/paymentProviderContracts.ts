// Currency and provider states are parsed at the boundary. Never use a
// floating-point multiplication to create a provider charge.
export function nprToPaisa(value: unknown): number {
  const raw = String(value);
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) {
    throw new Error("Invalid NPR amount");
  }
  const [whole, fraction = ""] = raw.replaceAll(",", "").split(".");
  const paisa = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0") || "0");
  if (paisa <= 0n || paisa > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("NPR amount is outside the supported range");
  }
  return Number(paisa);
}

export type ProviderStatus = "PENDING" | "COMPLETED" | "FAILED" | "CANCELLED" | "EXPIRED" | "REFUNDED";

export function assertSandboxEndpoint(raw: string, allowedHost: string): void {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.hostname !== allowedHost ||
      url.username || url.password || url.search || url.hash) {
    throw new Error("Payment provider endpoint must use the official sandbox host");
  }
}

export function assertKhaltiHostedUrl(raw: string, pidx: string): void {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.hostname !== "test-pay.khalti.com" ||
      url.username || url.password || url.hash || url.searchParams.get("pidx") !== pidx) {
    throw new Error("Khalti returned an invalid sandbox payment URL");
  }
}

export function esewaStatus(status: unknown): ProviderStatus {
  switch (status) {
    case "COMPLETE": return "COMPLETED";
    case "CANCELED": return "CANCELLED";
    case "NOT_FOUND": return "EXPIRED";
    case "FULL_REFUND": return "REFUNDED";
    case "PENDING":
    case "AMBIGUOUS":
    case "PARTIAL_REFUND": return "PENDING";
    default: throw new Error("Unrecognized eSewa status");
  }
}

export function khaltiStatus(status: unknown): ProviderStatus {
  switch (status) {
    case "Completed": return "COMPLETED";
    case "Expired": return "EXPIRED";
    case "User canceled": return "CANCELLED";
    case "Refunded": return "REFUNDED";
    case "Pending":
    case "Initiated":
    case "Partially Refunded": return "PENDING";
    default: throw new Error("Unrecognized Khalti status");
  }
}
