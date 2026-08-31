"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  expiresAtIso: string;
  holdMinutes?: number;
};

function formatRemaining(ms: number) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** Countdown until a pending reservation expires. */
export function ReservationTimer({
  expiresAtIso,
  holdMinutes = 15,
}: Props) {
  const router = useRouter();
  const expiresAt = Date.parse(expiresAtIso);
  const [remainingMs, setRemainingMs] = useState(() => expiresAt - Date.now());

  useEffect(() => {
    const tick = () => {
      const left = expiresAt - Date.now();
      setRemainingMs(left);
      if (left <= 0) {
        router.refresh();
      }
    };

    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [expiresAt, router]);

  const expired = remainingMs <= 0;
  const urgent = remainingMs > 0 && remainingMs <= 60_000;

  return (
    <div
      className={`mt-3 border-2 px-3 py-2.5 ${
        expired
          ? "border-bosch-red/50 bg-bosch-red/10"
          : urgent
            ? "border-bosch-red text-bosch-red"
            : "border-[color:var(--panel-border)]"
      }`}
    >
      <p className="ticket-label">
        {expired ? "Reservation expired" : "Pay within"}
      </p>
      <p
        className={`mt-1 font-display text-3xl tabular-nums tracking-wide ${
          expired || urgent ? "text-bosch-red" : ""
        }`}
      >
        {expired ? "0:00" : formatRemaining(remainingMs)}
      </p>
      <p className="ticket-muted mt-1 text-[11px] sm:text-xs">
        {expired
          ? "This hold was released. Reserve again from the tickets page."
          : `Unpaid reservations are cancelled after ${holdMinutes} minutes.`}
      </p>
    </div>
  );
}
