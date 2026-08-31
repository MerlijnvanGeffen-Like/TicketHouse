export const EVENT = {
  title: process.env.EVENT_TITLE ?? "House Warming",
  date: process.env.EVENT_DATE ?? "Saturday 12 September · 20:00",
  capacity: Number(process.env.EVENT_CAPACITY ?? 120),
  priceCents: Number(process.env.TICKET_PRICE_CENTS ?? 1000),
  maxPerOrder: 2,
  /** How long a pending reservation holds capacity before it expires */
  reservationMinutes: Number(process.env.RESERVATION_MINUTES ?? 15),
  /** Optional invite link to the party WhatsApp group */
  whatsappGroupUrl: process.env.NEXT_PUBLIC_WHATSAPP_GROUP_URL ?? "",
} as const;

export function reservationHoldMs() {
  return EVENT.reservationMinutes * 60_000;
}

export function orderExpiresAt(createdAtIso: string): Date {
  return new Date(Date.parse(createdAtIso) + reservationHoldMs());
}

export function isReservationExpired(createdAtIso: string, now = Date.now()) {
  return now >= orderExpiresAt(createdAtIso).getTime();
}

export function formatEuro(cents: number): string {
  return new Intl.NumberFormat("nl-NL", {
    style: "currency",
    currency: "EUR",
  }).format(cents / 100);
}
