// The site no longer uses a service worker. Devices that turned on alerts
// for the retired text channels still have one installed: browsers fetch this
// file to update it, and this version ends the alerts and removes itself.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const sub = await self.registration.pushManager?.getSubscription();
      if (sub) await sub.unsubscribe();
      await self.registration.unregister();
    })(),
  );
});
