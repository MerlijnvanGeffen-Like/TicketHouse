import { EVENT, formatEuro } from "@/lib/event";
import { getRemainingCapacity } from "@/lib/orders";
import { EventLogo } from "@/components/event-logo";
import { PartyBackground } from "@/components/party-background";
import { TicketForm } from "./ticket-form";

export const dynamic = "force-dynamic";

export default async function TicketsPage() {
  let remaining = 0;
  let loadError: string | null = null;

  try {
    remaining = await getRemainingCapacity();
  } catch (err) {
    loadError =
      err instanceof Error &&
      err.message.includes("Missing Supabase service role configuration")
        ? "Supabase is not configured yet. Copy .env.example to .env.local and add your project keys."
        : "Ticket availability is temporarily unavailable.";
  }

  return (
    <main className="viewport-shell relative isolate flex flex-col">
      <PartyBackground />

      <div className="page-fit relative z-10 mx-auto flex h-full w-full max-w-lg flex-col justify-center px-3 py-2 sm:max-w-xl sm:px-6 sm:py-8">
        <header className="shrink-0">
          <h1 className="mt-0 w-full">
            <EventLogo />
          </h1>
          <p className="ticket-date">
            <span>{EVENT.date}</span>
          </p>
        </header>

        <div className="ticket-panel relative mt-3 shrink min-h-0 p-3 sm:mt-8 sm:p-7">
          <div className="flex items-end justify-between gap-2 sm:gap-3">
            <div>
              <p className="ticket-label">Ticket price</p>
              <p className="mt-0.5 font-display text-xl tracking-wide sm:mt-1 sm:text-4xl">
                {formatEuro(EVENT.priceCents)}
              </p>
            </div>

            <div className="ticket-stamp px-2.5 py-1.5 text-center text-bosch-red sm:px-3 sm:py-2">
              <p className="text-[11px] tracking-[0.22em] uppercase sm:text-[13px]">
                Tickets Left
              </p>
              <p className="mt-0.5 font-display text-xl leading-none sm:text-3xl">
                {loadError ? "-" : remaining}
              </p>
            </div>
          </div>

          <div
            aria-hidden
            className="my-3 h-px w-full opacity-30 sm:my-5"
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, var(--panel-border) 0 6px, transparent 6px 12px)",
            }}
          />

          {loadError ? (
            <p className="border-2 border-bosch-red/30 bg-bosch-red/5 px-3 py-2 text-sm text-bosch-red">
              {loadError}
            </p>
          ) : (
            <TicketForm
              remaining={remaining}
              priceLabel={formatEuro(EVENT.priceCents)}
              doublePriceLabel={formatEuro(EVENT.priceCents * 2)}
            />
          )}
        </div>
      </div>
    </main>
  );
}
