"use client";

import { browserClient } from "@/lib/supabase/browser";

// Browser side of The Net's phone and desktop alerts: shared by the switch
// on The Net and the prompt that offers alerts to every member.

export const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/** Set when the member turns alerts off, so they aren't turned back on for them. */
const OFF = "rf-alerts-off";
/** When the member said "Not now" to the prompt. */
const LATER = "rf-alerts-later";
const ASK_AGAIN_MS = 30 * 86_400_000;

export const pushSupported = () =>
  Boolean(vapidKey) && typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const installed = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

function urlBase64ToUint8Array(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string | null) => {
    try {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch {
      // Private mode: nothing to remember.
    }
  },
};

export const turnedOff = () => store.get(OFF) === "1";
export const askLater = () => store.set(LATER, String(Date.now()));
export const askedRecently = () => Date.now() - Number(store.get(LATER) ?? 0) < ASK_AGAIN_MS;

export async function currentSubscription() {
  return (await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription()) ?? null;
}

/** Subscribes this browser (asking for permission if needed) and saves it. */
export async function enableAlerts(): Promise<"on" | "blocked" | "off"> {
  if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") {
    return Notification.permission === "denied" ? "blocked" : "off";
  }
  const reg =
    (await navigator.serviceWorker.getRegistration("/")) ??
    (await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }));
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey!) }));
  const json = sub.toJSON();
  const { error } = await browserClient().rpc("save_push_subscription", {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? "",
    p_auth: json.keys?.auth ?? "",
  });
  if (error) throw error;
  store.set(OFF, null);
  return "on";
}

/** Unsubscribes this browser and remembers the choice. */
export async function disableAlerts() {
  store.set(OFF, "1");
  const sub = await currentSubscription();
  if (sub) {
    await browserClient().rpc("delete_push_subscription", { p_endpoint: sub.endpoint });
    await sub.unsubscribe();
  }
}
