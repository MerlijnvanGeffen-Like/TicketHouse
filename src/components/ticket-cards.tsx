import type { Ticket } from "@/lib/types";
import { qrToDataUrl } from "@/lib/qr";

type Props = {
  tickets: Ticket[];
  buyerName: string;
};

export async function TicketCards({ tickets, buyerName }: Props) {
  const withQr = await Promise.all(
    tickets.map(async (ticket) => ({
      ticket,
      qr: await qrToDataUrl(ticket.qr_token),
    })),
  );

  return (
    <section className="mt-6 space-y-4 sm:mt-10 sm:space-y-6">
      <h2 className="ticket-title text-xl sm:text-3xl">Your tickets</h2>
      {withQr.map(({ ticket, qr }) => (
        <article key={ticket.id} className="ticket-panel p-4 sm:p-8">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-display text-lg tracking-wide sm:text-xl">
                {buyerName}
              </p>
              <p className="ticket-muted mt-1 text-sm">
                Ticket {ticket.ticket_number} of {tickets.length}
              </p>
            </div>
            <div className="ticket-stamp shrink-0 px-2 py-1.5 text-center text-bosch-red">
              <p className="text-[8px] tracking-[0.18em] uppercase">Admit</p>
              <p className="font-display text-lg leading-none">
                1
              </p>
            </div>
          </div>

          <div className="mt-5 flex justify-center bg-bosch-white p-2 sm:mt-6 sm:p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qr}
              alt={`QR code for ticket ${ticket.ticket_number}`}
              className="h-44 w-44 max-w-full sm:h-56 sm:w-56"
            />
          </div>

          <p className="mt-6 text-center text-sm font-medium uppercase tracking-wider">
            {ticket.checked_in ? (
              <span className="text-bosch-red">Used · Arrived</span>
            ) : (
              <span className="text-bosch-red">Valid · Show at the door</span>
            )}
          </p>
        </article>
      ))}
    </section>
  );
}
