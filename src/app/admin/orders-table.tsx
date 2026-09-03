"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  cancelOrderAction,
  markPaidAction,
  markUnusedAction,
  markUsedAction,
} from "./actions";
import { formatEuro } from "@/lib/event";
import type { OrderWithCheckIn } from "@/lib/types";

type Props = {
  orders: OrderWithCheckIn[];
};

function attendanceLabel(order: OrderWithCheckIn): {
  text: string;
  className: string;
} {
  if (order.status === "pending") {
    return { text: "Pending", className: "text-amber-600" };
  }
  if (order.status === "cancelled") {
    return { text: "Cancelled", className: "ticket-muted" };
  }

  const used = order.checked_in_count;
  const total = order.quantity;

  if (used <= 0) {
    return { text: "Paid · not arrived", className: "text-emerald-600" };
  }
  if (used >= total) {
    return {
      text: total === 1 ? "Used" : `Used (${used}/${total})`,
      className: "text-bosch-red",
    };
  }
  return {
    text: `Partial · ${used}/${total} used`,
    className: "text-bosch-red",
  };
}

function OrderActions({
  order,
  pending,
  onMarkPaid,
  onCancel,
  onMarkUsed,
  onMarkUnused,
}: {
  order: OrderWithCheckIn;
  pending: boolean;
  onMarkPaid: (id: string) => void;
  onCancel: (id: string) => void;
  onMarkUsed: (id: string) => void;
  onMarkUnused: (id: string) => void;
}) {
  const fullyUsed =
    order.status === "paid" && order.checked_in_count >= order.quantity;
  const noneUsed = order.status === "paid" && order.checked_in_count === 0;

  return (
    <div className="flex flex-wrap gap-2">
      {order.status === "pending" ? (
        <>
          <button
            type="button"
            disabled={pending}
            onClick={() => onMarkPaid(order.id)}
            className="rounded-sm bg-bosch-red px-3 py-1.5 text-xs font-semibold text-bosch-white disabled:opacity-50"
          >
            Mark as paid
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => onCancel(order.id)}
            className="admin-btn admin-btn--sm disabled:opacity-50"
          >
            Cancel
          </button>
        </>
      ) : null}
      {order.status === "cancelled" ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => onMarkPaid(order.id)}
          className="rounded-sm bg-bosch-red px-3 py-1.5 text-xs font-semibold text-bosch-white disabled:opacity-50"
        >
          Mark as paid
        </button>
      ) : null}
      {order.status === "paid" ? (
        <>
          <Link
            href={`/admin/orders/${order.id}`}
            className="admin-btn admin-btn--sm"
          >
            View ticket
          </Link>
          <button
            type="button"
            disabled={pending || fullyUsed}
            onClick={() => onMarkUsed(order.id)}
            className="rounded-sm bg-bosch-red px-3 py-1.5 text-xs font-semibold text-bosch-white disabled:opacity-40"
          >
            Used
          </button>
          <button
            type="button"
            disabled={pending || noneUsed}
            onClick={() => onMarkUnused(order.id)}
            className="admin-btn admin-btn--sm disabled:opacity-40"
          >
            Unused
          </button>
        </>
      ) : null}
    </div>
  );
}

export function OrdersTable({ orders }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.email.toLowerCase().includes(q) ||
        o.order_reference.toLowerCase().includes(q),
    );
  }, [orders, query]);

  function onMarkPaid(orderId: string) {
    startTransition(async () => {
      await markPaidAction(orderId);
      router.refresh();
    });
  }

  function onCancel(orderId: string) {
    if (!confirm("Cancel this reservation and release the tickets?")) {
      return;
    }
    startTransition(async () => {
      await cancelOrderAction(orderId);
      router.refresh();
    });
  }

  function onMarkUsed(orderId: string) {
    startTransition(async () => {
      await markUsedAction(orderId);
      router.refresh();
    });
  }

  function onMarkUnused(orderId: string) {
    startTransition(async () => {
      await markUnusedAction(orderId);
      router.refresh();
    });
  }

  if (orders.length === 0) {
    return <p className="ticket-muted mt-6">No orders yet.</p>;
  }

  return (
    <div className="mt-5 sm:mt-6">
      <label htmlFor="order-search" className="ticket-label block">
        Search
      </label>
      <input
        id="order-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Name, email, or reference…"
        className="ticket-input mt-1 max-w-md"
        autoComplete="off"
      />
      {query.trim() ? (
        <p className="ticket-muted mt-2 text-xs">
          {filtered.length} of {orders.length} orders
        </p>
      ) : null}

      {filtered.length === 0 ? (
        <p className="ticket-muted mt-5">No orders match that search.</p>
      ) : (
        <>
          {/* Mobile: stacked cards */}
          <ul className="mt-4 space-y-3 md:hidden">
            {filtered.map((order) => {
              const attendance = attendanceLabel(order);
              return (
                <li key={order.id} className="ticket-panel p-4 [animation:none]">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{order.name}</p>
                      <p className="ticket-muted mt-0.5 truncate text-xs">
                        {order.email}
                      </p>
                    </div>
                    <p
                      className={`shrink-0 text-right text-xs font-medium ${attendance.className}`}
                    >
                      {attendance.text}
                    </p>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                    <div>
                      <dt className="ticket-label">Qty</dt>
                      <dd className="mt-0.5 font-medium">{order.quantity}</dd>
                    </div>
                    <div>
                      <dt className="ticket-label">Amount</dt>
                      <dd className="mt-0.5 font-medium">
                        {formatEuro(order.amount_cents)}
                      </dd>
                    </div>
                    <div>
                      <dt className="ticket-label">Ref</dt>
                      <dd className="mt-0.5 font-mono text-xs">
                        {order.order_reference}
                      </dd>
                    </div>
                    <div>
                      <dt className="ticket-label">Created</dt>
                      <dd className="ticket-muted mt-0.5 text-xs">
                        {new Date(order.created_at).toLocaleString("nl-NL", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-3 border-t border-[color:var(--hairline)] pt-3">
                    <OrderActions
                      order={order}
                      pending={pending}
                      onMarkPaid={onMarkPaid}
                      onCancel={onCancel}
                      onMarkUsed={onMarkUsed}
                      onMarkUnused={onMarkUnused}
                    />
                  </div>
                </li>
              );
            })}
          </ul>

          {/* Desktop: full table */}
          <div className="ticket-panel mt-4 hidden [animation:none] md:block">
            <table className="w-full table-fixed text-left text-sm">
              <thead>
                <tr className="border-b border-[color:var(--hairline)]">
                  <th className="ticket-label w-[14%] px-3 py-3 lg:px-4">
                    Name
                  </th>
                  <th className="ticket-label w-[16%] px-3 py-3 lg:px-4">
                    Email
                  </th>
                  <th className="ticket-label w-[5%] px-3 py-3 lg:px-4">Qty</th>
                  <th className="ticket-label w-[9%] px-3 py-3 lg:px-4">
                    Amount
                  </th>
                  <th className="ticket-label w-[10%] px-3 py-3 lg:px-4">Ref</th>
                  <th className="ticket-label w-[14%] px-3 py-3 lg:px-4">
                    Status
                  </th>
                  <th className="ticket-label w-[10%] px-3 py-3 lg:px-4">
                    Created
                  </th>
                  <th className="ticket-label w-[22%] px-3 py-3 lg:px-4">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((order) => {
                  const attendance = attendanceLabel(order);
                  return (
                    <tr
                      key={order.id}
                      className="border-b border-[color:var(--hairline)] last:border-0"
                    >
                      <td className="truncate px-3 py-3 font-medium lg:px-4">
                        {order.name}
                      </td>
                      <td className="ticket-muted truncate px-3 py-3 lg:px-4">
                        {order.email}
                      </td>
                      <td className="px-3 py-3 lg:px-4">{order.quantity}</td>
                      <td className="px-3 py-3 lg:px-4">
                        {formatEuro(order.amount_cents)}
                      </td>
                      <td className="truncate px-3 py-3 font-mono text-xs lg:px-4">
                        {order.order_reference}
                      </td>
                      <td
                        className={`px-3 py-3 font-medium lg:px-4 ${attendance.className}`}
                      >
                        {attendance.text}
                      </td>
                      <td className="ticket-muted px-3 py-3 text-xs lg:px-4">
                        {new Date(order.created_at).toLocaleString("nl-NL", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </td>
                      <td className="px-3 py-3 lg:px-4">
                        <OrderActions
                          order={order}
                          pending={pending}
                          onMarkPaid={onMarkPaid}
                          onCancel={onCancel}
                          onMarkUsed={onMarkUsed}
                          onMarkUnused={onMarkUnused}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
