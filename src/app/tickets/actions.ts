"use server";

import { redirect } from "next/navigation";
import { reserveTickets } from "@/lib/orders";
import { EVENT } from "@/lib/event";

export type ReserveState = {
  error?: string;
};

export async function reserveAction(
  _prev: ReserveState,
  formData: FormData,
): Promise<ReserveState> {
  const name = String(formData.get("name") ?? "");
  const email = String(formData.get("email") ?? "");
  const quantity = Number(formData.get("quantity") ?? 0);

  if (!name.trim()) {
    return { error: "Please enter your name." };
  }
  if (!email.trim() || !email.includes("@")) {
    return { error: "Please enter a valid email." };
  }
  if (
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > EVENT.maxPerOrder
  ) {
    return { error: "Choose 1 ticket, or 2 with a +1." };
  }

  let manageToken: string;
  try {
    ({ manageToken } = await reserveTickets({ name, email, quantity }));
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Reservation failed. Try again.";
    return { error: message };
  }

  redirect(`/order/${manageToken}`);
}
