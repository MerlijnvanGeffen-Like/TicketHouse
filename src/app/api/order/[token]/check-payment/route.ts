import { NextResponse } from "next/server";
import { getOrderByManageToken } from "@/lib/orders";
import { syncBunqPaymentForOrder } from "@/lib/bunq/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const lastSyncByToken = new Map<string, number>();
const MIN_SYNC_INTERVAL_MS = 12_000;

type Params = { params: Promise<{ token: string }> };

/**
 * Buyer-facing payment check — only tries to match against THIS order.
 */
export async function POST(_request: Request, { params }: Params) {
  const { token } = await params;
  if (!token || token.length < 16) {
    return NextResponse.json({ error: "Invalid token" }, { status: 400 });
  }

  const result = await getOrderByManageToken(token);
  if (!result) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  let { order, ticketCount } = result;
  let synced = false;
  let syncError: string | null = null;

  if (order.status === "pending" && process.env.BUNQ_API_KEY) {
    const now = Date.now();
    const last = lastSyncByToken.get(token) ?? 0;
    if (now - last >= MIN_SYNC_INTERVAL_MS) {
      lastSyncByToken.set(token, now);
      try {
        await syncBunqPaymentForOrder(order);
        synced = true;
        const refreshed = await getOrderByManageToken(token);
        if (refreshed) {
          order = refreshed.order;
          ticketCount = refreshed.ticketCount;
        }
      } catch (err) {
        syncError = err instanceof Error ? err.message : "Sync failed";
      }
    }
  }

  return NextResponse.json({
    status: order.status,
    paid: order.status === "paid",
    ticketCount,
    synced,
    syncError,
  });
}

export async function GET(request: Request, ctx: Params) {
  return POST(request, ctx);
}
