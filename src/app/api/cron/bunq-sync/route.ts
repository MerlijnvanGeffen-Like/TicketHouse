import { NextResponse } from "next/server";
import { syncBunqPayments } from "@/lib/bunq/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const header = request.headers.get("authorization");
  if (header === `Bearer ${secret}`) return true;

  // Vercel Cron sends this header when CRON_SECRET is set
  const cronHeader = request.headers.get("x-vercel-cron-secret");
  if (cronHeader === secret) return true;

  return false;
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!process.env.BUNQ_API_KEY) {
    return NextResponse.json(
      { error: "BUNQ_API_KEY not configured" },
      { status: 503 },
    );
  }

  try {
    const result = await syncBunqPayments();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sync failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return GET(request);
}
