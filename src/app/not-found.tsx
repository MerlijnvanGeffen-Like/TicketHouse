import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col px-6 py-20">
      <h1 className="text-4xl font-semibold">Not found</h1>
      <p className="ticket-muted mt-4">
        This page or order does not exist.
      </p>
      <Link
        href="/tickets"
        className="mt-8 inline-flex rounded-sm bg-bosch-red px-5 py-3 text-sm font-semibold text-bosch-white"
      >
        Back to tickets
      </Link>
    </main>
  );
}
