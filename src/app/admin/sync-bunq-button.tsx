"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { syncBunqAction } from "./actions";

export function SyncBunqButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function onSync() {
    setMessage(null);
    startTransition(async () => {
      const result = await syncBunqAction();
      if ("error" in result) {
        setMessage(result.error);
        return;
      }

      const lines = [
        `Checked ${result.checked} · matched ${result.matched}` +
          (result.recovered ? ` · recovered ${result.recovered}` : "") +
          (result.skippedAmbiguous
            ? ` · ${result.skippedAmbiguous} ambiguous`
            : ""),
      ];

      if (result.errors.length) {
        lines.push(`Errors: ${result.errors.join(" | ")}`);
      }

      if (result.matched === 0 && result.unmatchedSample.length > 0) {
        const sample = result.unmatchedSample[0]!;
        lines.push(
          `Latest unpaid: €${(sample.amountCents / 100).toFixed(2)} · "${sample.tikkiePayerName || sample.payerName || "-"}" · "${sample.description || "-"}"`,
        );
      }

      setMessage(lines.join("\n"));
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={onSync}
        disabled={pending}
        className="admin-btn disabled:opacity-50"
      >
        {pending ? "Syncing Bunq…" : "Sync Bunq payments"}
      </button>
      {message ? (
        <p className="ticket-muted max-w-md whitespace-pre-wrap text-xs">
          {message}
        </p>
      ) : null}
    </div>
  );
}
