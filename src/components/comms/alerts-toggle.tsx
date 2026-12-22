"use client";

import { useEffect, useState } from "react";
import { browserClient } from "@/lib/supabase/browser";

type State = "loading" | "unsupported" | "install" | "blocked" | "off" | "on" | "busy";

const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function urlBase64ToUint8Array(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
}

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
      if (!key || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        // iPhones only offer alerts to sites added to the Home Screen.
        next = typeof navigator !== "undefined" && isIos() && !installed() ? "install" : "unsupported";
      } else if (Notification.permission === "denied") {
        next = "blocked";
      } else {
        const reg = await navigator.serviceWorker.getRegistration("/");
        next = (await reg?.pushManager.getSubscription()) ? "on" : "off";
      }
      if (live) setState(next);
    })().catch(() => live && setState("unsupported"));
    return () => {
      live = false;
    };
  }, []);

  const turnOn = async () => {
    setError(null);
    setState("busy");
    try {
      if ((await Notification.requestPermission()) !== "granted") {
        setState(Notification.permission === "denied" ? "blocked" : "off");
        return;
      }
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key!) }));
      const json = sub.toJSON();
      const { error } = await browserClient().rpc("save_push_subscription", {
        p_endpoint: sub.endpoint,
        p_p256dh: json.keys?.p256dh ?? "",
        p_auth: json.keys?.auth ?? "",
      });
      if (error) throw error;
      setState("on");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't turn on alerts.");
      setState("off");
    }
  };

  const turnOff = async () => {
    setError(null);
    setState("busy");
    try {
      const sub = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
      if (sub) {
        await browserClient().rpc("delete_push_subscription", { p_endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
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
