import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Scanner } from "./scanner";

export default async function ScanPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login");
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col px-4 sm:px-6">
      <div className="flex items-end justify-between pt-8">
        <div>
          <p className="ticket-eyebrow text-[10px] font-medium text-bosch-red sm:text-[11px]">
            Check-in
          </p>
          <h1 className="ticket-title mt-2 text-3xl font-extrabold sm:text-4xl">
            Scanner
          </h1>
        </div>
        <Link
          href="/admin"
          className="text-sm font-medium text-bosch-red hover:underline"
        >
          ← Admin
        </Link>
      </div>
      <Scanner />
    </main>
  );
}
