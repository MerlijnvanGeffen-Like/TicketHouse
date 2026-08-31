import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { TicketCards } from "@/components/ticket-cards";
import { AdminResendTicketsButton } from "./admin-resend-tickets-button";
import type { Order, Ticket } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function AdminOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login");
  }

  const { id } = await params;
  const service = createServiceClient();

  const { data: order, error } = await service
    .from("orders")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error || !order) {
    notFound();
  }

  const { data: tickets } = await service
    .from("tickets")
    .select("*")
    .eq("order_id", id)
    .order("ticket_number", { ascending: true });

  const typedOrder = order as Order;
  const typedTickets = (tickets ?? []) as Ticket[];
  const usedCount = typedTickets.filter((t) => t.checked_in).length;
  const arrivalLabel =
    typedOrder.status !== "paid"
      ? typedOrder.status
      : usedCount === 0
        ? "Paid · not arrived"
        : usedCount >= typedTickets.length
          ? "Used"
          : `Partial · ${usedCount}/${typedTickets.length} used`;

  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 py-10 sm:px-6 sm:py-14">
      <Link
        href="/admin"
        className="text-sm font-medium text-bosch-red hover:underline"
      >
        ← Back to admin
      </Link>
      <p className="ticket-eyebrow mt-6 text-[10px] font-medium text-bosch-red sm:text-[11px]">
        Order
      </p>
      <h1 className="ticket-title mt-2 text-3xl font-extrabold sm:text-4xl">
        {typedOrder.name}
      </h1>
      <p className="ticket-muted mt-2 text-sm">
        {typedOrder.order_reference} · {arrivalLabel}
      </p>

      {typedOrder.status === "paid" && typedTickets.length > 0 ? (
        <>
          <AdminResendTicketsButton
            orderId={typedOrder.id}
            email={typedOrder.email}
            ticketsEmailSentAt={typedOrder.tickets_email_sent_at}
          />
          <TicketCards tickets={typedTickets} buyerName={typedOrder.name} />
        </>
      ) : (
        <p className="ticket-muted mt-10">
          No tickets available for this order yet.
        </p>
      )}
    </main>
  );
}
