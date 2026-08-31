import {
  EVENT,
  isReservationExpired,
  reservationHoldMs,
} from "@/lib/event";
import {
  generateOrderReference,
  generateSecureToken,
  hashToken,
} from "@/lib/crypto";
import { createServiceClient } from "@/lib/supabase/admin";
import { sendTicketsEmail } from "@/lib/email";
import { allocateTikkieLinkIndex } from "@/lib/tikkie";
import type { AdminStats, Order, OrderWithCheckIn, Ticket } from "@/lib/types";

/**
 * Cancel pending orders older than the reservation hold (default 15 min).
 * Releases capacity so others can buy.
 */
export async function expireStaleReservations(): Promise<number> {
  const supabase = createServiceClient();
  const cutoff = new Date(Date.now() - reservationHoldMs()).toISOString();

  const { data, error } = await supabase
    .from("orders")
    .update({ status: "cancelled" })
    .eq("status", "pending")
    .lt("created_at", cutoff)
    .select("id");

  if (error) {
    throw new Error(error.message);
  }

  return data?.length ?? 0;
}

export async function getRemainingCapacity(): Promise<number> {
  await expireStaleReservations();

  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("active_ticket_count");

  if (error) {
    throw new Error(error.message);
  }

  const active = typeof data === "number" ? data : 0;
  return Math.max(0, EVENT.capacity - active);
}

export async function reserveTickets(input: {
  name: string;
  email: string;
  quantity: number;
}): Promise<{ order: Order; manageToken: string }> {
  const { name, email, quantity } = input;

  if (!name.trim() || !email.trim()) {
    throw new Error("Name and email are required");
  }
  if (quantity < 1 || quantity > EVENT.maxPerOrder) {
    throw new Error("Invalid quantity");
  }

  await expireStaleReservations();

  const manageToken = generateSecureToken();
  const manageTokenHash = hashToken(manageToken);
  const orderReference = generateOrderReference();
  const amountCents = quantity * EVENT.priceCents;

  const supabase = createServiceClient();
  const { data, error } = await supabase.rpc("reserve_order", {
    p_name: name.trim(),
    p_email: email.trim().toLowerCase(),
    p_quantity: quantity,
    p_amount_cents: amountCents,
    p_order_reference: orderReference,
    p_manage_token_hash: manageTokenHash,
    p_capacity: EVENT.capacity,
  });

  if (error) {
    if (error.message.includes("SOLD_OUT")) {
      throw new Error("Not enough tickets remaining");
    }
    if (error.message.includes("INVALID_QUANTITY")) {
      throw new Error("Invalid quantity");
    }
    throw new Error(error.message);
  }

  const order = data as Order;

  // Pin a Tikkie rotation slot so this order keeps the same pay link
  try {
    const linkIndex = await allocateTikkieLinkIndex(quantity, order.id);
    const { data: updated, error: linkError } = await supabase
      .from("orders")
      .update({ tikkie_link_index: linkIndex })
      .eq("id", order.id)
      .select("*")
      .maybeSingle();

    if (!linkError && updated) {
      return { order: updated as Order, manageToken };
    }

    // Column may not exist yet — still return order; URL falls back to ranking
    if (linkError) {
      console.warn(
        "Could not store tikkie_link_index (run supabase/tikkie-link-index.sql?):",
        linkError.message,
      );
    }
  } catch (err) {
    console.warn(
      "Tikkie link allocation skipped:",
      err instanceof Error ? err.message : err,
    );
  }

  return { order, manageToken };
}

const ticketsEmailSentKey = (orderId: string) => `tickets_email_sent:${orderId}`;

async function hasTicketsEmailClaimInSettings(orderId: string): Promise<boolean> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("app_settings")
    .select("key")
    .eq("key", ticketsEmailSentKey(orderId))
    .maybeSingle();

  if (error) {
    console.warn("Could not read ticket email claim:", error.message);
    return false;
  }

  return Boolean(data);
}

async function claimTicketsEmailSendInSettings(orderId: string): Promise<boolean> {
  const supabase = createServiceClient();
  const { error } = await supabase.from("app_settings").insert({
    key: ticketsEmailSentKey(orderId),
    value: { claimed_at: new Date().toISOString() },
  });

  if (!error) {
    return true;
  }

  if (error.code === "23505") {
    return false;
  }

  console.warn("Could not claim ticket email send (fallback):", error.message);
  return false;
}

async function releaseTicketsEmailClaimInSettings(orderId: string) {
  const supabase = createServiceClient();
  const { error } = await supabase
    .from("app_settings")
    .delete()
    .eq("key", ticketsEmailSentKey(orderId));

  if (error) {
    console.warn("Could not release ticket email claim (fallback):", error.message);
  }
}

async function markTicketsEmailSent(orderId: string) {
  const supabase = createServiceClient();
  const sentAt = new Date().toISOString();
  const { error } = await supabase
    .from("orders")
    .update({ tickets_email_sent_at: sentAt })
    .eq("id", orderId);

  if (error?.message.includes("tickets_email_sent_at")) {
    await supabase.from("app_settings").upsert({
      key: ticketsEmailSentKey(orderId),
      value: { sent_at: sentAt },
    });
    return;
  }

  if (error) {
    console.warn(
      "Could not store tickets_email_sent_at (run supabase/tickets-email-sent.sql?):",
      error.message,
    );
  }
}

async function hasTicketsEmailBeenSent(order: Order): Promise<boolean> {
  if (order.tickets_email_sent_at) {
    return true;
  }

  return hasTicketsEmailClaimInSettings(order.id);
}

async function claimTicketsEmailSend(orderId: string): Promise<boolean> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .update({ tickets_email_sent_at: new Date().toISOString() })
    .eq("id", orderId)
    .is("tickets_email_sent_at", null)
    .select("id")
    .maybeSingle();

  if (!error) {
    return Boolean(data);
  }

  if (error.message.includes("tickets_email_sent_at")) {
    console.warn(
      "Missing tickets_email_sent_at column — using app_settings fallback until migration runs.",
    );
    return claimTicketsEmailSendInSettings(orderId);
  }

  console.warn("Could not claim ticket email send:", error.message);
  return false;
}

async function releaseTicketsEmailClaim(orderId: string) {
  const supabase = createServiceClient();
  const { error } = await supabase
    .from("orders")
    .update({ tickets_email_sent_at: null })
    .eq("id", orderId);

  if (error?.message.includes("tickets_email_sent_at")) {
    await releaseTicketsEmailClaimInSettings(orderId);
    return;
  }

  if (error) {
    console.warn("Could not release ticket email claim:", error.message);
  }
}

async function emailTicketsForOrder(
  order: Order,
  tickets: Ticket[],
  force = false,
): Promise<{ sent: boolean; error?: string; skipped?: boolean }> {
  if (tickets.length === 0) {
    return { sent: false, error: "No tickets to send." };
  }

  if (!force && (await hasTicketsEmailBeenSent(order))) {
    return { sent: true, skipped: true };
  }

  if (!force) {
    const claimed = await claimTicketsEmailSend(order.id);
    if (!claimed) {
      return { sent: true, skipped: true };
    }
  }

  const mail = await sendTicketsEmail({
    to: order.email,
    name: order.name,
    orderReference: order.order_reference,
    tickets: tickets.map((ticket) => ({
      ticketNumber: ticket.ticket_number,
      qrToken: ticket.qr_token,
    })),
  });

  if (!mail.sent) {
    if (!force) {
      await releaseTicketsEmailClaim(order.id);
    }
    console.warn(
      `Tickets email failed for ${order.order_reference}:`,
      mail.error ?? "unknown error",
    );
    return mail;
  }

  if (force) {
    await markTicketsEmailSent(order.id);
  }

  return { sent: true };
}

/** Idempotent ticket email — skips if already sent unless force=true. */
export async function deliverTicketsEmail(
  orderId: string,
  options: { force?: boolean } = {},
): Promise<{ sent: boolean; error?: string }> {
  const order = await getOrderById(orderId);
  if (!order) {
    return { sent: false, error: "Order not found." };
  }
  if (order.status !== "paid") {
    return { sent: false, error: "Order is not paid yet." };
  }

  const tickets = await getTicketsByOrderId(orderId);
  return emailTicketsForOrder(order, tickets, options.force ?? false);
}

export async function getTicketsByOrderId(orderId: string): Promise<Ticket[]> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("tickets")
    .select("*")
    .eq("order_id", orderId)
    .order("ticket_number", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as Ticket[];
}

export async function getOrderByManageToken(
  manageToken: string,
): Promise<{ order: Order; ticketCount: number } | null> {
  await expireStaleReservations();

  const supabase = createServiceClient();
  const tokenHash = hashToken(manageToken);

  const { data: order, error } = await supabase
    .from("orders")
    .select("*")
    .eq("manage_token_hash", tokenHash)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!order) {
    return null;
  }

  // Belt-and-suspenders if expire raced
  if (
    order.status === "pending" &&
    isReservationExpired(order.created_at as string)
  ) {
    await supabase
      .from("orders")
      .update({ status: "cancelled" })
      .eq("id", order.id)
      .eq("status", "pending");
    order.status = "cancelled";
  }

  const { data: tickets, error: ticketsError } = await supabase
    .from("tickets")
    .select("*")
    .eq("order_id", order.id)
    .order("ticket_number", { ascending: true });

  if (ticketsError) {
    throw new Error(ticketsError.message);
  }

  return {
    order: order as Order,
    ticketCount: tickets?.length ?? 0,
  };
}

export async function getOrderById(orderId: string): Promise<Order | null> {
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  return (data as Order) ?? null;
}

export async function listOrders(): Promise<OrderWithCheckIn[]> {
  await expireStaleReservations();

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("orders")
    .select("*, tickets(checked_in)")
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []).map((row) => {
    const raw = row as Order & { tickets?: { checked_in: boolean }[] | null };
    const tickets = raw.tickets ?? [];
    return {
      id: raw.id,
      name: raw.name,
      email: raw.email,
      quantity: raw.quantity,
      amount_cents: raw.amount_cents,
      order_reference: raw.order_reference,
      manage_token_hash: raw.manage_token_hash,
      status: raw.status,
      bunq_payment_id: raw.bunq_payment_id,
      created_at: raw.created_at,
      checked_in_count: tickets.filter((t) => t.checked_in).length,
    };
  });
}

export async function getAdminStats(): Promise<AdminStats> {
  const orders = await listOrders();
  const reserved = orders
    .filter((o) => o.status === "pending")
    .reduce((sum, o) => sum + o.quantity, 0);
  const paidOrders = orders.filter((o) => o.status === "paid");
  const paid = paidOrders.reduce((sum, o) => sum + o.quantity, 0);
  const used = paidOrders.reduce((sum, o) => sum + o.checked_in_count, 0);
  const moneyReceivedCents = paidOrders.reduce(
    (sum, o) => sum + o.amount_cents,
    0,
  );

  return {
    capacity: EVENT.capacity,
    remaining: Math.max(0, EVENT.capacity - reserved - paid),
    reserved,
    paid,
    used,
    moneyReceivedCents,
  };
}

/**
 * Idempotent: if already paid with tickets, returns existing tickets.
 * Creates exactly `quantity` tickets with random QR tokens once.
 */
export async function markOrderPaid(
  orderId: string,
): Promise<{ order: Order; tickets: Ticket[] }> {
  const supabase = createServiceClient();

  const { data: order, error } = await supabase
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .single();

  if (error || !order) {
    throw new Error("Order not found");
  }

  if (order.status === "cancelled") {
    throw new Error("Cannot mark a cancelled order as paid");
  }

  const { data: existingTickets, error: existingError } = await supabase
    .from("tickets")
    .select("*")
    .eq("order_id", orderId)
    .order("ticket_number", { ascending: true });

  if (existingError) {
    throw new Error(existingError.message);
  }

  if (order.status === "paid" && (existingTickets?.length ?? 0) > 0) {
    return {
      order: order as Order,
      tickets: existingTickets as Ticket[],
    };
  }

  if (order.status !== "paid") {
    const { error: updateError } = await supabase
      .from("orders")
      .update({ status: "paid" })
      .eq("id", orderId)
      .eq("status", "pending");

    if (updateError) {
      throw new Error(updateError.message);
    }
  }

  // Re-check tickets to stay idempotent under concurrent clicks
  const { data: again, error: againError } = await supabase
    .from("tickets")
    .select("*")
    .eq("order_id", orderId)
    .order("ticket_number", { ascending: true });

  if (againError) {
    throw new Error(againError.message);
  }

  if ((again?.length ?? 0) > 0) {
    const { data: paidOrder } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .single();

    return {
      order: (paidOrder as Order) ?? ({ ...order, status: "paid" } as Order),
      tickets: again as Ticket[],
    };
  }

  const rows = Array.from({ length: order.quantity }, (_, i) => {
    const qrToken = generateSecureToken();
    return {
      order_id: orderId,
      ticket_number: i + 1,
      qr_token: qrToken,
      qr_token_hash: hashToken(qrToken),
      checked_in: false,
    };
  });

  const { data: inserted, error: insertError } = await supabase
    .from("tickets")
    .insert(rows)
    .select("*")
    .order("ticket_number", { ascending: true });

  if (insertError) {
    // Unique violation = concurrent insert already created tickets
    if (insertError.code === "23505") {
      const { data: concurrent } = await supabase
        .from("tickets")
        .select("*")
        .eq("order_id", orderId)
        .order("ticket_number", { ascending: true });

      const { data: paidOrder } = await supabase
        .from("orders")
        .select("*")
        .eq("id", orderId)
        .single();

      return {
        order: (paidOrder as Order) ?? ({ ...order, status: "paid" } as Order),
        tickets: (concurrent ?? []) as Ticket[],
      };
    }
    throw new Error(insertError.message);
  }

  const { data: paidOrder } = await supabase
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .single();

  const paid = (paidOrder as Order) ?? ({ ...order, status: "paid" } as Order);
  const createdTickets = (inserted ?? []) as Ticket[];

  await emailTicketsForOrder(paid, createdTickets);

  const { data: refreshedOrder } = await supabase
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .single();

  return {
    order: (refreshedOrder as Order) ?? paid,
    tickets: createdTickets,
  };
}

export async function cancelOrder(orderId: string): Promise<Order> {
  const supabase = createServiceClient();

  const { data: order, error } = await supabase
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .single();

  if (error || !order) {
    throw new Error("Order not found");
  }

  if (order.status === "paid") {
    throw new Error("Cannot cancel a paid order");
  }

  if (order.status === "cancelled") {
    return order as Order;
  }

  const { data, error: updateError } = await supabase
    .from("orders")
    .update({ status: "cancelled" })
    .eq("id", orderId)
    .eq("status", "pending")
    .select("*")
    .single();

  if (updateError) {
    throw new Error(updateError.message);
  }

  return data as Order;
}

export async function checkInByQrToken(qrToken: string): Promise<
  | { outcome: "valid"; name: string; ticketNumber: number }
  | { outcome: "already_used"; name: string; ticketNumber: number }
  | { outcome: "invalid" }
> {
  const trimmed = qrToken.trim();
  if (!trimmed) {
    return { outcome: "invalid" };
  }

  const supabase = createServiceClient();
  const tokenHash = hashToken(trimmed);

  const { data: ticket, error } = await supabase
    .from("tickets")
    .select("*, orders(name, status)")
    .eq("qr_token_hash", tokenHash)
    .maybeSingle();

  if (error || !ticket) {
    return { outcome: "invalid" };
  }

  const related = ticket.orders as
    | { name: string; status: string }
    | { name: string; status: string }[]
    | null;

  const orderMeta = Array.isArray(related) ? related[0] : related;

  if (!orderMeta || orderMeta.status !== "paid") {
    return { outcome: "invalid" };
  }

  if (ticket.checked_in) {
    return {
      outcome: "already_used",
      name: orderMeta.name,
      ticketNumber: ticket.ticket_number,
    };
  }

  const { data: updated, error: updateError } = await supabase
    .from("tickets")
    .update({
      checked_in: true,
      checked_in_at: new Date().toISOString(),
    })
    .eq("id", ticket.id)
    .eq("checked_in", false)
    .select("*")
    .maybeSingle();

  if (updateError) {
    throw new Error(updateError.message);
  }

  // Lost the race — already checked in
  if (!updated) {
    return {
      outcome: "already_used",
      name: orderMeta.name,
      ticketNumber: ticket.ticket_number,
    };
  }

  return {
    outcome: "valid",
    name: orderMeta.name,
    ticketNumber: ticket.ticket_number,
  };
}

/** Mark all tickets on a paid order as used or unused (manual door override). */
export async function setOrderTicketsUsed(
  orderId: string,
  used: boolean,
): Promise<void> {
  const supabase = createServiceClient();

  const { data: order, error } = await supabase
    .from("orders")
    .select("id, status")
    .eq("id", orderId)
    .maybeSingle();

  if (error || !order) {
    throw new Error("Order not found");
  }
  if (order.status !== "paid") {
    throw new Error("Only paid orders can be marked used/unused");
  }

  const { error: updateError } = await supabase
    .from("tickets")
    .update({
      checked_in: used,
      checked_in_at: used ? new Date().toISOString() : null,
    })
    .eq("order_id", orderId);

  if (updateError) {
    throw new Error(updateError.message);
  }
}
