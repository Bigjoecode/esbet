"use client";

import { useStore } from "@/lib/store";

/** Short messages that confirm an action or report a problem. */
export default function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6"
    >
      {toasts.map((t) => (
        <p
          key={t.id}
          className={`animate-rise rounded-lg border px-4 py-2.5 text-sm font-medium shadow-xl shadow-black/50 ${
            t.kind === "success"
              ? "border-up/40 bg-[#0f2a22] text-up"
              : t.kind === "error"
                ? "border-down/40 bg-[#2d1416] text-down"
                : "border-line bg-surface-3 text-ink"
          }`}
        >
          {t.text}
        </p>
      ))}
    </div>
  );
}
