import { EVENT } from "@/lib/event";
import { createServiceClient } from "@/lib/supabase/admin";
import type { Order } from "@/lib/types";

/** Tikkie shared links typically allow ~30 payments; we rotate earlier. */
export const TIKKIE_MAX_USES_PER_LINK = Number(
  process.env.TIKKIE_MAX_USES_PER_LINK ?? 25,
);

function priceKeyEuros(quantity: number): number {
  return (quantity * EVENT.priceCents) / 100;
}

/** Env prefix, e.g. quantity 1 → TIKKIE_10, quantity 2 → TIKKIE_20 */
function envPrefix(quantity: number): string {
  const euros = priceKeyEuros(quantity);
  if (Number.isInteger(euros) && euros > 0) {
    return `TIKKIE_${euros}`;
  }
  return `TIKKIE_${quantity * 10}`;
}

/**
 * Collect rotation pool for a ticket quantity.
 * Supports:
 *   TIKKIE_10_URLS=url1,url2,url3
 *   or TIKKIE_10_URL + TIKKIE_10_URL_2 + TIKKIE_10_URL_3 …
 */
export function listTikkieUrls(quantity: number): string[] {
  const prefix = envPrefix(quantity);
  const fromList = (process.env[`${prefix}_URLS`] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (fromList.length > 0) {
    return fromList;
  }

  const urls: string[] = [];
  const primary = process.env[`${prefix}_URL`]?.trim();
  if (primary) urls.push(primary);

  for (let i = 2; i <= 20; i += 1) {
    const next = process.env[`${prefix}_URL_${i}`]?.trim();
    if (next) urls.push(next);
  }

  return urls;
}

export function tikkieUrlAt(quantity: number, linkIndex: number): string {
  const urls = listTikkieUrls(quantity);
  if (urls.length === 0) {
    throw new Error(`Missing Tikkie URL(s) for quantity ${quantity}`);
  }
  const index = Math.min(Math.max(0, linkIndex), urls.length - 1);
  return urls[index]!;
}

/** How many pending+paid orders already use this quantity (for slot allocation). */
export async function countActiveOrdersForQuantity(
  quantity: number,
  excludeOrderId?: string,
): Promise<number> {
  const supabase = createServiceClient();
  let query = supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("quantity", quantity)
    .in("status", ["pending", "paid"]);

  if (excludeOrderId) {
    query = query.neq("id", excludeOrderId);
  }

  const { count, error } = await query;

  if (error) {
    throw new Error(error.message);
  }
  return count ?? 0;
}

/** Pick link index 0,1,2… so each URL is used at most TIKKIE_MAX_USES_PER_LINK times. */
export async function allocateTikkieLinkIndex(
  quantity: number,
  excludeOrderId?: string,
): Promise<number> {
  const urls = listTikkieUrls(quantity);
  if (urls.length === 0) {
    throw new Error(`Missing Tikkie URL(s) for quantity ${quantity}`);
  }

  const prior = await countActiveOrdersForQuantity(quantity, excludeOrderId);
  const index = Math.floor(prior / TIKKIE_MAX_USES_PER_LINK);
  return Math.min(index, urls.length - 1);
}

/**
 * Resolve payment URL for an order. Prefers stored tikkie_link_index;
 * otherwise derives a stable index from creation order among siblings.
 */
export async function getTikkieUrlForOrder(order: Order): Promise<string> {
  if (
    typeof order.tikkie_link_index === "number" &&
    order.tikkie_link_index >= 0
  ) {
    return tikkieUrlAt(order.quantity, order.tikkie_link_index);
  }

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .select("id")
    .eq("quantity", order.quantity)
    .in("status", ["pending", "paid"])
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  const pos = (data ?? []).findIndex((row) => row.id === order.id);
  const index = Math.floor(Math.max(pos, 0) / TIKKIE_MAX_USES_PER_LINK);
  return tikkieUrlAt(order.quantity, index);
}
