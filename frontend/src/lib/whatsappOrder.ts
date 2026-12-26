import type { Product } from "@/lib/catalog";

export const WHATSAPP_ORDER_NUMBER = "9779713256553";
export const WHATSAPP_ORDER_DISPLAY_NUMBER = "+977 9713256553";
export const WHATSAPP_ENQUIRY_URL = `https://wa.me/${WHATSAPP_ORDER_NUMBER}`;

export type WhatsAppOrderItem = {
  product: Pick<Product, "id" | "name" | "price" | "sku" | "unit">;
  qty: number;
};

export type WhatsAppOrderDetails = {
  reference: string;
  customerName: string;
  phone: string;
  address: string;
  mapUrl?: string;
  notes?: string;
  items: WhatsAppOrderItem[];
  subtotal: number;
};

export type RememberedWhatsAppDetails = {
  version: 1;
  expiresAt: number;
  customerName: string;
  phone: string;
  address: string;
  mapUrl: string;
};

export const REMEMBERED_DETAILS_KEY = "novamart-whatsapp-details:v1";

const nepaliPhonePattern = /^(?:\+?977[- ]?)?(?:9[6789]\d{8})$/;

export function normalizeNepaliPhone(value: string) {
  return value.replace(/[\s()-]/g, "");
}

export function isValidNepaliMobile(value: string) {
  return nepaliPhonePattern.test(normalizeNepaliPhone(value));
}

export function createWhatsAppReference(now = new Date()) {
  const date = [
    String(now.getFullYear()).slice(-2),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("");
  const suffix = crypto
    .randomUUID()
    .replaceAll("-", "")
    .slice(0, 16)
    .toUpperCase();
  return `WA-${date}-${suffix}`;
}

const draftKey = 'pasalho-request-v1';
let currentDraft: { hash: string; reference: string; until: number } | undefined;

// Persist only a fingerprint and a reference. Delivery information stays out of this cache.
export async function requestReference(message: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message));
  const hash = Array.from(new Uint8Array(bytes)).join('.');
  let previous = currentDraft;
  try { previous = JSON.parse(sessionStorage.getItem(draftKey) || 'null') ?? currentDraft; } catch { /* private browsing */ }
  if (previous?.hash === hash && previous.until > Date.now() &&
      /^WA-\d{6}-[A-F0-9]{16}$/.test(previous.reference)) return previous.reference;
  currentDraft = { hash, reference: createWhatsAppReference(), until: Date.now() + 86400000 };
  try { sessionStorage.setItem(draftKey, JSON.stringify(currentDraft)); } catch { /* memory fallback */ }
  return currentDraft.reference;
}

export function forgetRememberedDetails() {
  try { localStorage.removeItem(REMEMBERED_DETAILS_KEY); } catch { /* storage disabled */ }
}

function singleLine(value: string) { return value.replace(/\s+/g, " ").trim(); }

function money(value: number) {
  return `Rs. ${value.toLocaleString("en-NP", { maximumFractionDigits: 2 })}`;
}

export function buildWhatsAppMessage(details: WhatsAppOrderDetails) {
  const itemLines = details.items.map((item) => {
    const unit = item.product.unit ? ` (${item.product.unit})` : "";
    const sku = item.product.sku?.trim();
    const code = sku && /^[A-Za-z0-9_.-]{1,80}$/.test(sku) ? sku : "?";
    return `${item.qty} x ${singleLine(item.product.name + unit)} - ${money(item.product.price * item.qty)} [SKU:${code}]`;
  });
  const optionalLines = [
    details.mapUrl ? `Map: ${singleLine(details.mapUrl)}` : "",
    details.notes ? `Notes: ${singleLine(details.notes)}` : "",
  ].filter(Boolean);

  return [
    `New order request #${details.reference}`,
    "",
    `Name: ${singleLine(details.customerName)}`,
    `Phone: ${normalizeNepaliPhone(details.phone)}`,
    "",
    "Items:",
    ...itemLines,
    "",
    `Current subtotal: ${money(details.subtotal)}`,
    "Delivery charge: To be confirmed",
    "Final total: To be confirmed",
    "",
    `Address: ${singleLine(details.address)}`,
    ...optionalLines,
    "",
    "Please confirm stock, final price, delivery charge, payment method, and delivery time.",
  ].join("\n");
}

export function buildWhatsAppUrl(message: string) {
  return `https://wa.me/${WHATSAPP_ORDER_NUMBER}?text=${encodeURIComponent(message)}`;
}

export function loadRememberedDetails(): RememberedWhatsAppDetails | null {
  try {
    const raw = localStorage.getItem(REMEMBERED_DETAILS_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<RememberedWhatsAppDetails>;
    if (value.version !== 1 || typeof value.expiresAt !== "number" || value.expiresAt <= Date.now()) {
      forgetRememberedDetails();
      return null;
    }
    if (
      ![value.customerName, value.phone, value.address, value.mapUrl].every(
        (field) => typeof field === "string",
      )
    )
      return null;
    return value as RememberedWhatsAppDetails;
  } catch {
    return null;
  }
}

export function saveRememberedDetails(
  details: Omit<RememberedWhatsAppDetails, "version" | "expiresAt">,
) {
  try {
    localStorage.setItem(
      REMEMBERED_DETAILS_KEY,
      JSON.stringify({ version: 1, expiresAt: Date.now() + 30 * 86400000, ...details }),
    );
  } catch {
    // Ordering still works when browser storage is disabled or full.
  }
}
