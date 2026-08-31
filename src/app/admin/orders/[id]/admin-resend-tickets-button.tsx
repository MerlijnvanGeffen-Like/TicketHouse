"use client";

import { useState, useTransition } from "react";
import { resendTicketsEmailAction } from "@/app/admin/actions";

type Props = {
  orderId: string;
  email: string;
  ticketsEmailSentAt: string | null | undefined;
};

export function AdminResendTicketsButton({
  orderId,
  email,
  ticketsEmailSentAt,
}: Props) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleClick() {
    setMessage(null);
    setError(null);
    startTransition(async () => {
      const result = await resendTicketsEmailAction(orderId);
      if (result.error) {
        setError(result.error);
        return;
      }
      setMessage(`Ticket email sent to ${email}.`);
    });
  }

  return (
    <div className="mt-6">
      <button
        type="button"
        disabled={pending}
        onClick={handleClick}
        className="admin-btn disabled:opacity-50"
      >
        {pending ? "Sending…" : "Email tickets to buyer"}
      </button>
      <p className="ticket-muted mt-2 text-xs">
        {ticketsEmailSentAt
          ? `Last sent: ${new Date(ticketsEmailSentAt).toLocaleString("nl-NL")}`
          : "Ticket email not sent yet (or delivery not recorded)."}
      </p>
      {message ? (
        <p className="mt-2 text-xs text-foreground">{message}</p>
      ) : null}
      {error ? (
        <p className="mt-2 text-xs text-bosch-red">{error}</p>
      ) : null}
    </div>
  );
}
