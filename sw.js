/* Boatswain Group service worker.
 * Cache public application pages and static assets only. Never cache API responses,
 * authenticated requests, wallet data, or provider webhooks.
 */
const CACHE_NAME = "boatswain-shell-v6";
const APP_SHELL = [
  "./",
  "./index.html",
  "./farm-world.html",
  "./home-designer.html",
  "./construction-studio.html",
  "./academy.html",
  "./workforce.html",
  "./farm-operations.html",
  "./property-income.html",
  "./404.html",
  "./manifest.webmanifest",
  "./architectural-model.js",
  "./assets/boatswain-app-icon.svg",
  "./assets/academy-portal.js",
  "./assets/workforce-portal.js",
  "./assets/farm-operations.js",
  "./assets/livestock-care-planner.js",
  "./assets/property-income-planner.js",
  "./assets/farm-market.js",
  "./assets/estate-experience.js",
  "./assets/construction-studio.js",
  "./vendor/clipper-lib-6.4.2.js",
  "./vendor/three/three.module.min.js",
  "./vendor/three/examples/jsm/loaders/GLTFLoader.js",
  "./vendor/three/examples/jsm/webxr/VRButton.js",
  "./vendor/three/examples/jsm/utils/BufferGeometryUtils.js",
  "./vendor/three/examples/jsm/exporters/GLTFExporter.js"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith("boatswain-shell-") && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.includes("/api/") || url.pathname.includes("/functions/v1/")) return;
  if (request.headers.has("authorization")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)));
        }
        return response;
      }).catch(async () => {
        const cachedPage = await caches.match(request);
        return cachedPage || await caches.match("./index.html");
      })
    );
    return;
  }

  if (["script", "style", "image", "font"].includes(request.destination)) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)));
        }
        return response;
      }))
    );
  }
});
