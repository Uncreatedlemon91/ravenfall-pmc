"use client";

import { useEffect, useState } from "react";
import { currentSubscription, disableAlerts, enableAlerts, installed, isIos, pushSupported } from "@/lib/push-client";

type State = "loading" | "unsupported" | "install" | "blocked" | "off" | "on" | "busy";

/**
 * Turns phone and desktop alerts for The Net on or off in this browser:
 * mentions and mentor messages, even when the site is closed.
 */
export function AlertsToggle() {
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      let next: State;
      if (!pushSupported()) {
        // iPhones only offer alerts to sites added to the Home Screen.
        next = isIos() && !installed() ? "install" : "unsupported";
      } else if (Notification.permission === "denied") {
        next = "blocked";
      } else {
        next = (await currentSubscription()) ? "on" : "off";
      }
      if (live) setState(next);
    })().catch(() => live && setState("unsupported"));
    // The prompt elsewhere on the page may turn alerts on meanwhile.
    const sync = () => void currentSubscription().then((s) => live && setState((p) => (p === "busy" ? p : s ? "on" : p)));
    window.addEventListener("rf-alerts-changed", sync);
    return () => {
      live = false;
      window.removeEventListener("rf-alerts-changed", sync);
    };
  }, []);

  const turnOn = async () => {
    setError(null);
    setState("busy");
    try {
      setState(await enableAlerts());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't turn on alerts.");
      setState("off");
    }
  };

  const turnOff = async () => {
    setError(null);
    setState("busy");
    try {
      await disableAlerts();
      setState("off");
    } catch {
      setState("on");
    }
  };

  if (state === "loading" || state === "unsupported") return null;
  return (
    <div className="rounded-sm border border-border p-3 text-xs">
      <div className="flex items-center justify-between gap-3">
        <p className="label-mono text-muted">Phone alerts</p>
        {state === "on" || state === "off" || state === "busy" ? (
          <button
            type="button"
            role="switch"
            aria-checked={state === "on"}
            aria-label="Alerts for mentions and mentor messages"
            disabled={state === "busy"}
            onClick={state === "on" ? turnOff : turnOn}
            className="relative h-5 w-9 shrink-0 rounded-full border border-border bg-surface-2 transition-colors aria-checked:border-accent aria-checked:bg-accent/30 disabled:opacity-50"
          >
            <span aria-hidden className={`absolute top-0.5 h-3.5 w-3.5 rounded-full transition-all ${state === "on" ? "left-[18px] bg-accent" : "left-0.5 bg-muted"}`} />
          </button>
        ) : null}
      </div>
      <p className="mt-1.5 text-muted">
        {state === "install"
          ? "On iPhone, tap Share then Add to Home Screen, open Ravenfall from there, and turn alerts on."
          : state === "blocked"
            ? "Notifications are blocked for this site. Allow them in your browser's site settings."
            : state === "on"
              ? "On for this device: mentions and mentor messages."
              : "Get mentions and mentor messages on this device, even with the site closed."}
      </p>
      {error ? <p role="alert" className="mt-1 text-accent">{error}</p> : null}
    </div>
  );
}
