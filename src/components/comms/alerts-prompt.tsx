"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { commsName } from "@/content/nav";
import { askedRecently, askLater, currentSubscription, enableAlerts, pushSupported, turnedOff } from "@/lib/push-client";

/**
 * Alerts on by default, as far as browsers allow: a device where
 * notifications are already allowed is subscribed without asking, and
 * everyone else is offered them once (again after 30 days if they say
 * "Not now"). Members who switch alerts off stay off.
 */
export function AlertsPrompt() {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const path = usePathname();

  useEffect(() => {
    if (!pushSupported() || turnedOff()) return;
    let live = true;
    (async () => {
      if (Notification.permission === "granted") {
        if (!(await currentSubscription())) {
          await enableAlerts();
          window.dispatchEvent(new Event("rf-alerts-changed"));
        }
      } else if (Notification.permission === "default" && !askedRecently() && live) {
        setAsk(true);
      }
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // Out of the way while typing on The Net (its own switch is there).
  if (!ask || path.startsWith("/comms/")) return null;

  const turnOn = async () => {
    setBusy(true);
    try {
      const result = await enableAlerts();
      if (result === "off") askLater();
    } catch {
      askLater();
    }
    window.dispatchEvent(new Event("rf-alerts-changed"));
    setAsk(false);
  };

  return createPortal(
    <div
      role="dialog"
      aria-label="Turn on alerts"
      className="fixed inset-x-3 bottom-3 z-40 animate-fade-up rounded-sm border border-accent/50 bg-surface p-4 shadow-2xl sm:inset-x-auto sm:bottom-6 sm:left-6 sm:max-w-sm"
    >
      <p className="label-mono text-accent">Alerts</p>
      <p className="mt-1.5 text-sm">
        Get a notification when someone @mentions you on {commsName} or your mentor messages you, even with the site closed.
      </p>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={turnOn} disabled={busy} className="btn-primary px-4 py-2 disabled:opacity-50">
          Turn on
        </button>
        <button
          type="button"
          onClick={() => {
            askLater();
            setAsk(false);
          }}
          className="btn-ghost px-4 py-2"
        >
          Not now
        </button>
      </div>
    </div>,
    document.body,
  );
}
