"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

type Props = {
  token: string;
};

/**
 * While payment is pending: poll Bunq matching and refresh when paid.
 */
export function PaymentChecker({ token }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function check(manual: boolean) {
    if (checking) return;
    setChecking(true);
    if (manual) setMessage("Checking Bunq for your payment…");

    try {
      const res = await fetch(`/api/order/${encodeURIComponent(token)}/check-payment`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        paid?: boolean;
        syncError?: string | null;
        error?: string;
      };

      if (!res.ok) {
        setMessage(data.error ?? "Could not check payment.");
        return;
      }

      if (data.paid) {
        setMessage("Payment found, sending your tickets by email…");
        startTransition(() => router.refresh());
        return;
      }

      if (data.syncError) {
        setMessage(data.syncError);
        return;
      }

      if (manual) {
        setMessage(
          "No matching payment yet. Pay via Tikkie, then try again in a moment.",
        );
      }
    } catch {
      if (manual) setMessage("Network error while checking payment.");
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    const runCheck = (manual: boolean) => {
      void check(manual);
    };

    const timeoutId = window.setTimeout(() => runCheck(false), 0);
    const intervalId = window.setInterval(() => runCheck(false), 15_000);

    return () => {
      window.clearTimeout(timeoutId);
      window.clearInterval(intervalId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <div className="mt-4 space-y-2">
      <button
        type="button"
        disabled={checking || pending}
        onClick={() => void check(true)}
        className="admin-btn w-full disabled:opacity-50"
      >
        {checking || pending ? "Checking…" : "I've paid, check now"}
      </button>
      {message ? (
        <p className="ticket-muted text-center text-[11px] sm:text-xs">{message}</p>
      ) : (
        <p className="ticket-muted text-center text-[11px] sm:text-xs">
          We check automatically every few seconds after you pay.
        </p>
      )}
    </div>
  );
}
