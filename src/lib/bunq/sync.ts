import { createServiceClient } from "@/lib/supabase/admin";
import { expireStaleReservations, markOrderPaid } from "@/lib/orders";
import type { Order } from "@/lib/types";
import { listIncomingPayments, type IncomingPayment } from "./client";
import {
  descriptionHasReference,
  namesLikelyMatch,
  orderNameMatchScore,
  parseBunqDate,
  paymentWithinTimeWindow,
} from "./match";

export type MatchType = "reference" | "name";

export type SyncResult = {
  checked: number;
  matched: number;
  matches: Array<{
    orderId: string;
    orderReference: string;
    bunqPaymentId: string;
    matchType: MatchType;
    payerName: string;
  }>;
  skippedAmbiguous: number;
  recovered: number;
  unmatchedSample: Array<{
    id: string;
    amountCents: number;
    payerName: string;
    tikkiePayerName: string;
    description: string;
    created: string;
  }>;
  errors: string[];
};

async function alreadyMatchedPaymentIds(
  paymentIds: string[],
): Promise<Set<string>> {
  if (paymentIds.length === 0) return new Set();
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("payment_matches")
    .select("bunq_payment_id")
    .in("bunq_payment_id", paymentIds);

  if (error) {
    throw new Error(error.message);
  }

  return new Set((data ?? []).map((r) => r.bunq_payment_id as string));
}

async function listPendingOrders(): Promise<Order[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }
  return (data ?? []) as Order[];
}

async function recoverStuckMatches(result: SyncResult): Promise<Order[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("status", "pending")
    .not("bunq_payment_id", "is", null);

  if (error) {
    result.errors.push(`recover: ${error.message}`);
    return listPendingOrders();
  }

  for (const row of data ?? []) {
    const order = row as Order;
    try {
      await markOrderPaid(order.id);
      result.recovered += 1;
      result.matched += 1;
      result.matches.push({
        orderId: order.id,
        orderReference: order.order_reference,
        bunqPaymentId: order.bunq_payment_id ?? "",
        matchType: "reference",
        payerName: "(recovered)",
      });
    } catch (err) {
      result.errors.push(
        err instanceof Error
          ? `recover ${order.order_reference}: ${err.message}`
          : "recover failed",
      );
    }
  }

  return listPendingOrders();
}

async function applyMatch(input: {
  bunqPaymentId: string;
  orderId: string;
  matchType: MatchType;
  payerName: string;
  amountCents: number;
}) {
  await markOrderPaid(input.orderId);

  const supabase = createServiceClient();

  for (const matchType of [input.matchType, "name"] as MatchType[]) {
    const { error: matchError } = await supabase.from("payment_matches").insert({
      bunq_payment_id: input.bunqPaymentId,
      order_id: input.orderId,
      match_type: matchType,
      payer_name: input.payerName,
      amount_cents: input.amountCents,
    });

    if (!matchError || matchError.code === "23505") break;
    if (matchType === "name") {
      console.error("payment_matches insert failed:", matchError.message);
    }
  }

  const { error: orderError } = await supabase
    .from("orders")
    .update({ bunq_payment_id: input.bunqPaymentId })
    .eq("id", input.orderId)
    .is("bunq_payment_id", null);

  if (orderError) {
    console.error("bunq_payment_id update failed:", orderError.message);
  }
}

/** Strict: Tikkie "Van …" (or reference) must match THIS order + time + amount. */
export function paymentMatchesOrder(
  payment: IncomingPayment,
  order: Order,
): MatchType | null {
  if (order.bunq_payment_id) return null;
  if (order.amount_cents !== payment.amountCents) return null;
  if (!paymentWithinTimeWindow(payment.created, order.created_at)) return null;

  if (descriptionHasReference(payment.description, order.order_reference)) {
    return "reference";
  }

  // Prefer explicit Tikkie payer name — do not unlock via loose description alone
  const payer = payment.tikkiePayerName.trim();
  if (!payer) return null;

  if (
    namesLikelyMatch(order.name, payer, "", payer) &&
    orderNameMatchScore(order.name, payer, "", payer) >= 0.85
  ) {
    return "name";
  }

  return null;
}

/**
 * Global match: never guess when multiple pending orders fit the same payment.
 */
function findBestMatch(
  payment: IncomingPayment,
  pending: Order[],
): { order: Order; matchType: MatchType } | "ambiguous" | null {
  const hits: Array<{ order: Order; matchType: MatchType }> = [];

  for (const order of pending) {
    const matchType = paymentMatchesOrder(payment, order);
    if (matchType) hits.push({ order, matchType });
  }

  if (hits.length === 0) return null;
  if (hits.length > 1) return "ambiguous";
  return hits[0]!;
}

function emptyResult(): SyncResult {
  return {
    checked: 0,
    matched: 0,
    matches: [],
    skippedAmbiguous: 0,
    recovered: 0,
    unmatchedSample: [],
    errors: [],
  };
}

/**
 * Match Bunq payments against ONE order only (order-page check).
 * Prevents unlocking someone else's reservation by typing their name.
 */
export async function syncBunqPaymentForOrder(
  order: Order,
): Promise<SyncResult> {
  const result = emptyResult();

  await expireStaleReservations();

  if (order.status !== "pending") {
    return result;
  }

  const payments = await listIncomingPayments(100);
  result.checked = payments.length;

  const used = await alreadyMatchedPaymentIds(payments.map((p) => p.id));
  if (order.bunq_payment_id) used.add(order.bunq_payment_id);

  const orderedPayments = [...payments].sort((a, b) => {
    const ta = parseBunqDate(a.created);
    const tb = parseBunqDate(b.created);
    if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
    return ta - tb;
  });

  for (const payment of orderedPayments) {
    if (used.has(payment.id)) continue;

    const matchType = paymentMatchesOrder(payment, order);
    if (!matchType) continue;

    try {
      await applyMatch({
        bunqPaymentId: payment.id,
        orderId: order.id,
        matchType,
        payerName:
          payment.tikkiePayerName || payment.payerName || payment.description,
        amountCents: payment.amountCents,
      });

      result.matched += 1;
      result.matches.push({
        orderId: order.id,
        orderReference: order.order_reference,
        bunqPaymentId: payment.id,
        matchType,
        payerName:
          payment.tikkiePayerName || payment.payerName || payment.description,
      });
      break;
    } catch (err) {
      result.errors.push(
        err instanceof Error
          ? `${order.order_reference}: ${err.message}`
          : "Unknown sync error",
      );
    }
  }

  return result;
}

/**
 * Poll bunq and auto-mark matching pending orders as paid (admin / cron).
 */
export async function syncBunqPayments(): Promise<SyncResult> {
  const result = emptyResult();

  await expireStaleReservations();
  let pending = await recoverStuckMatches(result);

  const payments = await listIncomingPayments(100);
  result.checked = payments.length;

  const used = await alreadyMatchedPaymentIds(payments.map((p) => p.id));

  for (const order of pending) {
    if (order.bunq_payment_id) used.add(order.bunq_payment_id);
  }

  const orderedPayments = [...payments].sort((a, b) => {
    const ta = parseBunqDate(a.created);
    const tb = parseBunqDate(b.created);
    if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
    return ta - tb;
  });

  for (const payment of orderedPayments) {
    if (used.has(payment.id)) continue;

    const match = findBestMatch(payment, pending);
    if (!match) {
      if (result.unmatchedSample.length < 8) {
        result.unmatchedSample.push({
          id: payment.id,
          amountCents: payment.amountCents,
          payerName: payment.payerName,
          tikkiePayerName: payment.tikkiePayerName,
          description: payment.description,
          created: payment.created,
        });
      }
      continue;
    }
    if (match === "ambiguous") {
      result.skippedAmbiguous += 1;
      continue;
    }

    try {
      await applyMatch({
        bunqPaymentId: payment.id,
        orderId: match.order.id,
        matchType: match.matchType,
        payerName:
          payment.tikkiePayerName || payment.payerName || payment.description,
        amountCents: payment.amountCents,
      });

      used.add(payment.id);
      pending = pending.filter((o) => o.id !== match.order.id);
      result.matched += 1;
      result.matches.push({
        orderId: match.order.id,
        orderReference: match.order.order_reference,
        bunqPaymentId: payment.id,
        matchType: match.matchType,
        payerName:
          payment.tikkiePayerName || payment.payerName || payment.description,
      });
    } catch (err) {
      result.errors.push(
        err instanceof Error
          ? `${match.order.order_reference}: ${err.message}`
          : "Unknown sync error",
      );
    }
  }

  return result;
}
