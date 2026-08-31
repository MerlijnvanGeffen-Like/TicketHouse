import { notFound } from "next/navigation";
import Link from "next/link";
import { EVENT, formatEuro, orderExpiresAt } from "@/lib/event";
import { getOrderByManageToken, deliverTicketsEmail } from "@/lib/orders";
import { getTikkieUrlForOrder } from "@/lib/tikkie";
import { PartyBackground } from "@/components/party-background";
import { PaymentChecker } from "./payment-checker";
import { ReservationTimer } from "./reservation-timer";

export const dynamic = "force-dynamic";

const statusLabel: Record<string, string> = {
  pending: "Awaiting payment",
  paid: "Paid",
  cancelled: "Cancelled",
};

export default async function OrderPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const result = await getOrderByManageToken(token);

  if (!result) {
    notFound();
  }

  const { order } = result;
  const tikkieUrl =
    order.status === "pending" ? await getTikkieUrlForOrder(order) : null;
  const expiresAt = orderExpiresAt(order.created_at).toISOString();
  const isPaid = order.status === "paid";

  let ticketsEmailSent = false;
  let ticketsEmailError: string | null = null;

  if (isPaid) {
    const delivery = await deliverTicketsEmail(order.id);
    ticketsEmailSent = delivery.sent;
    if (!delivery.sent) {
      ticketsEmailError = delivery.error ?? "Could not send ticket email.";
    }
  }

  return (
    <main className="viewport-shell relative isolate flex flex-1 flex-col overflow-x-hidden">
      <PartyBackground />

      <div className="page-fit relative z-10 mx-auto flex h-full w-full max-w-lg flex-col justify-center px-3 py-2 sm:px-6 sm:py-8">
        <header className="shrink-0">
          <p className="ticket-eyebrow text-[10px] font-medium text-bosch-red sm:text-[11px]">
            {EVENT.title}
          </p>
          <h1 className="ticket-title mt-1 text-2xl font-extrabold tracking-tight sm:mt-2 sm:text-5xl">
            Your order
          </h1>
          <p className="ticket-date">
            <span>{statusLabel[order.status] ?? order.status}</span>
          </p>
          {order.status === "pending" ? (
            <ReservationTimer
              expiresAtIso={expiresAt}
              holdMinutes={EVENT.reservationMinutes}
            />
          ) : null}
          {isPaid ? (
            ticketsEmailSent ? (
              <p className="order-header-copy ticket-muted mt-2 text-xs sm:mt-3 sm:text-sm">
                Payment confirmed. Your QR tickets were emailed to{" "}
                <span className="text-foreground">{order.email}</span>, check your
                inbox (and spam). Show them at the door.
              </p>
            ) : (
              <p className="order-header-copy mt-2 text-xs text-bosch-red sm:mt-3 sm:text-sm">
                Payment confirmed, but we could not email your tickets to{" "}
                <span className="font-medium">{order.email}</span>
                {ticketsEmailError ? `: ${ticketsEmailError}` : "."} Message us in
                the WhatsApp group and we will help.
              </p>
            )
          ) : order.status === "pending" ? (
            <p className="order-header-copy ticket-muted mt-2 text-xs sm:mt-3 sm:text-sm">
              Pay below with Tikkie. After payment, your QR tickets are emailed to{" "}
              <span className="text-foreground">{order.email}</span>.
            </p>
          ) : null}
        </header>

        <div className="ticket-panel mt-3 shrink min-h-0 p-3 sm:mt-8 sm:p-7">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 sm:gap-x-4 sm:gap-y-4">
            <div className="col-span-2">
              <dt className="ticket-label">Name</dt>
              <dd className="mt-1 text-base font-medium sm:text-xl">{order.name}</dd>
            </div>
            <div>
              <dt className="ticket-label">Tickets</dt>
              <dd className="mt-1 text-base font-medium">{order.quantity}</dd>
            </div>
            <div>
              <dt className="ticket-label">Total</dt>
              <dd className="mt-1 text-xl font-semibold sm:text-2xl">
                {formatEuro(order.amount_cents)}
              </dd>
            </div>
            <div>
              <dt className="ticket-label">Reference</dt>
              <dd className="mt-1 font-mono text-sm font-medium sm:text-base">
                {order.order_reference}
              </dd>
            </div>
            <div>
              <dt className="ticket-label">Status</dt>
              <dd className="mt-1 text-sm font-medium sm:text-base">
                {statusLabel[order.status] ?? order.status}
              </dd>
            </div>
          </dl>

          {order.status === "pending" && tikkieUrl ? (
            <div className="mt-5 space-y-2 sm:mt-6">
              <a
                href={tikkieUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ticket-cta block w-full px-4 py-3.5 text-center text-lg font-semibold text-bosch-white sm:py-4"
              >
                Pay with Tikkie →
              </a>
              <p className="ticket-muted text-center text-[11px] sm:text-xs">
                Use the <span className="font-medium text-foreground">same
                name</span> as on the bank/Tikkie payment (
                <span className="font-medium text-foreground">{order.name}</span>
                ). Paying under another name will not unlock this order, the
                organiser must mark it paid. Optional: put{" "}
                <span className="font-mono font-medium text-foreground">
                  {order.order_reference}
                </span>{" "}
                in the description.
              </p>
              <PaymentChecker token={token} />
            </div>
          ) : null}

          {isPaid ? (
            <p className="ticket-muted mt-5 rounded-sm bg-surface-muted px-3 py-2 text-sm">
              Your tickets are only in your email, not on this page.
            </p>
          ) : null}

          <p className="ticket-muted mt-5 border-t border-[color:var(--hairline)] pt-4 text-[11px] leading-relaxed sm:text-xs">
            Problems with your ticket, or it still says unpaid after you paid?
            Let us know in the WhatsApp group
            {EVENT.whatsappGroupUrl ? (
              <>
                {" "}
                (
                <a
                  href={EVENT.whatsappGroupUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-bosch-red underline underline-offset-2"
                >
                  open group
                </a>
                )
              </>
            ) : null}
            .
          </p>

          {order.status === "cancelled" ? (
            <div className="mt-5 space-y-3">
              <p className="ticket-muted rounded-sm bg-surface-muted px-3 py-2 text-sm">
                This reservation expired or was cancelled. Tickets have been
                released.
              </p>
              <Link
                href="/tickets"
                className="ticket-cta inline-block bg-bosch-red px-5 py-3 text-sm font-semibold text-bosch-white"
              >
                Reserve again →
              </Link>
            </div>
          ) : null}
        </div>
      </div>
    </main>
  );
}
