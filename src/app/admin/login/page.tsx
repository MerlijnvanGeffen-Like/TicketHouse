import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";

export default async function AdminLoginPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/admin");
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12 sm:px-6 sm:py-20">
      <p className="ticket-eyebrow text-[10px] font-medium text-bosch-red sm:text-[11px]">
        Organiser
      </p>
      <h1 className="ticket-title mt-2 text-4xl font-extrabold sm:text-5xl">
        Login
      </h1>
      <p className="ticket-muted mt-3 text-sm sm:text-base">
        Sign in to manage reservations and scan tickets.
      </p>
      <div className="ticket-panel mt-6 p-5 sm:mt-8 sm:p-8">
        <LoginForm />
      </div>
    </main>
  );
}
