import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatEuro } from "@/lib/event";
import { getAdminStats, listOrders } from "@/lib/orders";
import { logoutAction } from "./actions";
import { OrdersTable } from "./orders-table";
import { SyncBunqButton } from "./sync-bunq-button";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login");
  }

  const [stats, orders] = await Promise.all([getAdminStats(), listOrders()]);

  return (
    <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 py-6 sm:px-6 sm:py-14">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-5">
        <div className="min-w-0">
          <p className="ticket-eyebrow text-[10px] font-medium text-bosch-red sm:text-[11px]">
            Organiser
          </p>
          <h1 className="ticket-title mt-2 text-3xl font-extrabold sm:text-5xl">
            Admin
          </h1>
          <p className="ticket-muted mt-2 truncate text-sm">{user.email}</p>
        </div>
        <div className="flex flex-wrap gap-2 sm:gap-3">
          <SyncBunqButton />
          <Link
            href="/admin/scan"
            className="ticket-cta bg-bosch-red px-4 py-2.5 text-sm font-semibold text-bosch-white sm:px-5 sm:py-3"
          >
            Open scanner
          </Link>
          <form action={logoutAction}>
            <button type="submit" className="admin-btn">
              Sign out
            </button>
          </form>
        </div>
      </header>

      <div className="mt-6 grid grid-cols-2 gap-2.5 sm:mt-10 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
        <Stat label="Left" value={String(stats.remaining)} />
        <Stat label="Reserved" value={String(stats.reserved)} />
        <Stat label="Paid tickets" value={String(stats.paid)} />
        <Stat label="Used / arrived" value={`${stats.used}/${stats.paid}`} />
        <Stat
          label="Money received"
          value={formatEuro(stats.moneyReceivedCents)}
        />
      </div>

      <h2 className="ticket-title mt-8 text-xl font-extrabold sm:mt-12 sm:text-3xl">
        Orders
      </h2>
      <OrdersTable orders={orders} />
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="ticket-panel p-4 sm:p-5">
      <p className="ticket-label">{label}</p>
      <p className="mt-2 font-display text-2xl tracking-wide sm:text-3xl">
        {value}
      </p>
    </div>
  );
}
