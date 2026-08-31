export type OrderStatus = "pending" | "paid" | "cancelled";

export type Order = {
  id: string;
  name: string;
  email: string;
  quantity: number;
  amount_cents: number;
  order_reference: string;
  manage_token_hash: string;
  status: OrderStatus;
  bunq_payment_id?: string | null;
  /** When QR ticket email was successfully sent via Resend */
  tickets_email_sent_at?: string | null;
  /** Which Tikkie URL in the rotation pool (0 = first link). */
  tikkie_link_index?: number | null;
  created_at: string;
};

/** Order row for admin list, with door check-in counts. */
export type OrderWithCheckIn = Order & {
  checked_in_count: number;
};

export type Ticket = {
  id: string;
  order_id: string;
  ticket_number: number;
  qr_token: string;
  qr_token_hash: string;
  checked_in: boolean;
  checked_in_at: string | null;
  created_at: string;
};

export type AdminStats = {
  capacity: number;
  remaining: number;
  reserved: number;
  paid: number;
  used: number;
  moneyReceivedCents: number;
};

export type ScanResult =
  | {
      outcome: "valid";
      name: string;
      ticketNumber: number;
    }
  | {
      outcome: "already_used";
      name: string;
      ticketNumber: number;
    }
  | {
      outcome: "invalid";
    };
