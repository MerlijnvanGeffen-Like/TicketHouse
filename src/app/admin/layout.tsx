import { PartyBackground } from "@/components/party-background";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative isolate flex min-h-dvh w-full max-w-[100vw] flex-1 flex-col overflow-x-hidden pb-8 sm:pb-10">
      <PartyBackground />
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}
