"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  cancelOrder,
  checkInByQrToken,
  deliverTicketsEmail,
  markOrderPaid,
  setOrderTicketsUsed,
} from "@/lib/orders";
import { syncBunqPayments, type SyncResult } from "@/lib/bunq/sync";
import type { ScanResult } from "@/lib/types";

async function requireOrganiser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("Unauthorized");
  }

  return user;
}

export async function markPaidAction(orderId: string) {
  await requireOrganiser();
  await markOrderPaid(orderId);
  revalidatePath("/admin");
  revalidatePath(`/admin/orders/${orderId}`);
}

export async function resendTicketsEmailAction(
  orderId: string,
): Promise<{ ok?: boolean; error?: string }> {
  await requireOrganiser();
  const result = await deliverTicketsEmail(orderId, { force: true });
  revalidatePath("/admin");
  revalidatePath(`/admin/orders/${orderId}`);
  if (!result.sent) {
    return { error: result.error ?? "Could not send ticket email." };
  }
  return { ok: true };
}

export async function cancelOrderAction(orderId: string) {
  await requireOrganiser();
  await cancelOrder(orderId);
  revalidatePath("/admin");
}

export async function markUsedAction(orderId: string) {
  await requireOrganiser();
  await setOrderTicketsUsed(orderId, true);
  revalidatePath("/admin");
  revalidatePath(`/admin/orders/${orderId}`);
}

export async function markUnusedAction(orderId: string) {
  await requireOrganiser();
  await setOrderTicketsUsed(orderId, false);
  revalidatePath("/admin");
  revalidatePath(`/admin/orders/${orderId}`);
}

export async function scanTicketAction(qrToken: string): Promise<ScanResult> {
  await requireOrganiser();
  return checkInByQrToken(qrToken);
}

export async function syncBunqAction(): Promise<
  SyncResult | { error: string }
> {
  await requireOrganiser();

  if (!process.env.BUNQ_API_KEY) {
    return { error: "BUNQ_API_KEY is not configured." };
  }

  try {
    const result = await syncBunqPayments();
    revalidatePath("/admin");
    return result;
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Bunq sync failed.",
    };
  }
}

export async function loginAction(
  _prev: { error?: string },
  formData: FormData,
): Promise<{ error?: string }> {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return { error: "Invalid login credentials." };
  }

  redirect("/admin");
}

export async function logoutAction() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}
