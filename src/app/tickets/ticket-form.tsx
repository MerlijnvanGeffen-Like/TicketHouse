"use client";

import { useActionState, useRef, useState } from "react";
import { reserveAction, type ReserveState } from "./actions";

const initialState: ReserveState = {};

type Props = {
  remaining: number;
  priceLabel: string;
  doublePriceLabel: string;
};

export function TicketForm({
  remaining,
  priceLabel,
  doublePriceLabel,
}: Props) {
  const [state, formAction, pending] = useActionState(
    reserveAction,
    initialState,
  );
  const [plusOne, setPlusOne] = useState(false);
  const [plusOneModalOpen, setPlusOneModalOpen] = useState(false);
  const [realNameModalOpen, setRealNameModalOpen] = useState(false);
  const realNameAckRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const modalOpen = plusOneModalOpen || realNameModalOpen;

  const soldOut = remaining <= 0;
  const canAddPlusOne = remaining >= 2;
  const quantity = plusOne && canAddPlusOne ? 2 : 1;
  const totalLabel = quantity === 2 ? doublePriceLabel : priceLabel;

  function handlePlusOneChange(checked: boolean) {
    if (!canAddPlusOne || soldOut) return;
    if (checked) {
      setPlusOneModalOpen(true);
      return;
    }
    setPlusOne(false);
  }

  function confirmPlusOne() {
    setPlusOne(true);
    setPlusOneModalOpen(false);
  }

  function cancelPlusOne() {
    setPlusOne(false);
    setPlusOneModalOpen(false);
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (realNameAckRef.current) return;
    event.preventDefault();
    setRealNameModalOpen(true);
  }

  function confirmRealName() {
    realNameAckRef.current = true;
    setRealNameModalOpen(false);
    formRef.current?.requestSubmit();
  }

  function cancelRealName() {
    setRealNameModalOpen(false);
  }

  return (
    <>
      {realNameModalOpen ? (
        <div
          className="ticket-modal-backdrop"
          role="presentation"
          onClick={cancelRealName}
        >
          <div
            className="ticket-modal"
            role="alertdialog"
            aria-labelledby="real-name-modal-title"
            aria-describedby="real-name-modal-desc"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="ticket-label">Your name</p>
            <h2 id="real-name-modal-title" className="ticket-title mt-2 text-2xl">
              Use your real name
            </h2>
            <p
              id="real-name-modal-desc"
              className="ticket-muted mt-3 text-sm leading-relaxed sm:text-base"
            >
              Fill in the same name you use on Tikkie or your bank account. Paying
              under another name won&apos;t send your ticket to you.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:gap-3">
              <button
                type="button"
                className="ticket-cta flex-1 px-4 py-3 text-center text-sm font-bold text-bosch-white sm:text-base"
                onClick={confirmRealName}
              >
                Got it, continue
              </button>
              <button
                type="button"
                className="ticket-modal-cancel flex-1 px-4 py-3 text-center text-sm font-semibold sm:text-base"
                onClick={cancelRealName}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {plusOneModalOpen ? (
        <div
          className="ticket-modal-backdrop"
          role="presentation"
          onClick={cancelPlusOne}
        >
          <div
            className="ticket-modal"
            role="alertdialog"
            aria-labelledby="plus-one-modal-title"
            aria-describedby="plus-one-modal-desc"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="ticket-label">Bring a +1</p>
            <h2 id="plus-one-modal-title" className="ticket-title mt-2 text-2xl">
              Partner only
            </h2>
            <p id="plus-one-modal-desc" className="ticket-muted mt-3 text-sm leading-relaxed sm:text-base">
              +1 is only for your partner, not a random friend.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:gap-3">
              <button
                type="button"
                className="ticket-cta flex-1 px-4 py-3 text-center text-sm font-bold text-bosch-white sm:text-base"
                onClick={confirmPlusOne}
              >
                Got it, add +1
              </button>
              <button
                type="button"
                className="ticket-modal-cancel flex-1 px-4 py-3 text-center text-sm font-semibold sm:text-base"
                onClick={cancelPlusOne}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <form
        ref={formRef}
        action={formAction}
        onSubmit={handleSubmit}
        className="space-y-2.5 sm:space-y-5"
      >
      <input type="hidden" name="quantity" value={quantity} />

      <div>
        <label htmlFor="plus-one" className="ticket-label block">
          Bring a +1
        </label>
        <label
          htmlFor="plus-one"
          className={`mt-1 flex cursor-pointer items-center justify-between gap-3 border-b-2 py-2 transition sm:py-2.5 ${
            plusOne && canAddPlusOne
              ? "border-bosch-red"
              : "border-[color:var(--input-line)]"
          } ${!canAddPlusOne || soldOut ? "cursor-not-allowed opacity-50" : ""}`}
        >
          <span className="ticket-muted text-sm sm:text-base">
            {!canAddPlusOne && !soldOut
              ? "Not enough tickets left"
              : plusOne
                ? "Yes, 2 tickets"
                : "No, just me"}
          </span>
          <input
            id="plus-one"
            type="checkbox"
            className="h-4 w-4 shrink-0 accent-bosch-red"
            checked={plusOne && canAddPlusOne}
            disabled={soldOut || !canAddPlusOne}
            onChange={(e) => handlePlusOneChange(e.target.checked)}
          />
        </label>
      </div>

      <div>
        <label htmlFor="name" className="ticket-label block">
          Name
        </label>
        <input
          id="name"
          name="name"
          type="text"
          required
          autoComplete="name"
          disabled={soldOut}
          className="ticket-input mt-1 disabled:opacity-50"
          placeholder="Your full name"
        />
      </div>

      <div>
        <label htmlFor="email" className="ticket-label block">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          disabled={soldOut}
          className="ticket-input mt-1 disabled:opacity-50"
          placeholder="you@email.com"
        />
      </div>

      {state.error ? (
        <p className="border-2 border-bosch-red/40 bg-bosch-red/5 px-3 py-2 text-sm text-bosch-red">
          {state.error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={soldOut || pending || modalOpen}
        className={`ticket-cta w-full px-4 py-3 text-left text-base font-bold text-bosch-white disabled:cursor-not-allowed disabled:opacity-50 sm:py-4 sm:text-lg ${
          modalOpen ? "ticket-cta--modal-open" : ""
        }`}
      >
        {soldOut
          ? "Sold out"
          : pending
            ? "Holding your spot…"
            : `Get in · ${totalLabel} →`}
      </button>
    </form>
    </>
  );
}
