"use client";

import { useEffect, useState } from "react";

type Toast = { id: number; message: string; tone: "ok" | "error" };

const EVENT = "ravenfall:toast";

/** Show a short confirmation in the corner of the screen, from any client component. */
export function toast(message: string, tone: Toast["tone"] = "ok") {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { message, tone } }));
}

/** Renders toasts sent with toast(). Mounted once, in the root layout. */
export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  useEffect(() => {
    let next = 0;
    const onToast = (e: Event) => {
      const { message, tone } = (e as CustomEvent<Omit<Toast, "id">>).detail;
      const id = ++next;
      setToasts((t) => [...t.slice(-2), { id, message, tone }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
    };
    window.addEventListener(EVENT, onToast);
    return () => window.removeEventListener(EVENT, onToast);
  }, []);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end"
    >
      {toasts.map((t) => (
        <p
          key={t.id}
          className={`card pointer-events-auto flex animate-toast-in items-center gap-3 border-l-4 px-4 py-3 text-sm shadow-lg shadow-black/40 ${
            t.tone === "ok" ? "border-l-ok" : "border-l-accent"
          }`}
        >
          <span aria-hidden className={t.tone === "ok" ? "text-ok" : "text-accent"}>
            {t.tone === "ok" ? "✓" : "!"}
          </span>
          {t.message}
        </p>
      ))}
    </div>
  );
}
