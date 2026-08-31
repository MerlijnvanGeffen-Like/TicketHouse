"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { scanTicketAction } from "../actions";
import type { ScanResult } from "@/lib/types";

export function Scanner() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(true);
  const [pending, startTransition] = useTransition();
  const processingRef = useRef(false);

  const handleCode = useCallback((text: string) => {
    if (processingRef.current) return;
    processingRef.current = true;
    setScanning(false);

    startTransition(async () => {
      try {
        const scanResult = await scanTicketAction(text);
        setResult(scanResult);
      } catch {
        setResult({ outcome: "invalid" });
      }
    });
  }, []);

  useEffect(() => {
    if (!scanning || result) return;

    const reader = new BrowserMultiFormatReader();
    let active = true;
    let controls: { stop: () => void } | null = null;

    async function start() {
      if (!videoRef.current) return;
      try {
        controls = await reader.decodeFromConstraints(
          {
            audio: false,
            video: {
              facingMode: { ideal: "environment" },
            },
          },
          videoRef.current,
          (res, err) => {
            if (!active) return;
            if (res) {
              handleCode(res.getText());
            }
            // NotFoundException is expected while scanning — ignore
            void err;
          },
        );
      } catch {
        if (active) {
          setError(
            "Camera access failed. Allow camera permission and use HTTPS.",
          );
        }
      }
    }

    void start();

    return () => {
      active = false;
      controls?.stop();
    };
  }, [scanning, result, handleCode]);

  function scanNext() {
    processingRef.current = false;
    setResult(null);
    setError(null);
    setScanning(true);
  }

  if (result) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
        {result.outcome === "valid" ? (
          <>
            <p className="ticket-title text-5xl font-extrabold text-emerald-600">
              VALID
            </p>
            <p className="mt-6 text-2xl font-medium">{result.name}</p>
            <p className="ticket-muted mt-2 text-lg">
              Ticket {result.ticketNumber}
            </p>
          </>
        ) : null}

        {result.outcome === "already_used" ? (
          <>
            <p className="ticket-title text-5xl font-extrabold text-amber-600">
              ALREADY USED
            </p>
            <p className="ticket-muted mt-6 text-xl">
              {result.name} · Ticket {result.ticketNumber}
            </p>
          </>
        ) : null}

        {result.outcome === "invalid" ? (
          <p className="ticket-title text-5xl font-extrabold text-bosch-red">
            INVALID
          </p>
        ) : null}

        <button
          type="button"
          onClick={scanNext}
          disabled={pending}
          className="ticket-cta mt-12 w-full max-w-sm bg-bosch-red px-6 py-5 text-xl font-semibold text-bosch-white disabled:opacity-50"
        >
          Scan next ticket
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col py-8">
      <div className="ticket-panel overflow-hidden !bg-[#121418] p-0">
        <video
          ref={videoRef}
          className="aspect-[3/4] w-full object-cover"
          muted
          playsInline
        />
      </div>
      <p className="ticket-muted mt-6 text-center">
        Point the rear camera at a ticket QR code
      </p>
      {error ? (
        <p className="mt-4 border-2 border-bosch-red/40 bg-bosch-red/5 px-4 py-3 text-center text-sm text-bosch-red">
          {error}
        </p>
      ) : null}
      {pending ? (
        <p className="ticket-muted mt-4 text-center text-sm">
          Checking ticket…
        </p>
      ) : null}
    </div>
  );
}
