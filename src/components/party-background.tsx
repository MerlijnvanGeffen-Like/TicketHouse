"use client";

import dynamic from "next/dynamic";

const EindhovenMap = dynamic(
  () => import("./eindhoven-map").then((m) => m.EindhovenMap),
  { ssr: false },
);

/** Eindhoven map backdrop — gray paper texture. */
export function PartyBackground() {
  return (
    <div
      aria-hidden
      className="party-bg pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <div className="absolute inset-0">
        <EindhovenMap />
      </div>

      <div className="paper-map-wash" />
      <div className="party-grain" />
      <div className="party-content-scrim" />
    </div>
  );
}
