"use strict";
const CACHE = "onilex-scanner-v3";
const FILES = ["scan.html", "css/style.css", "css/admin.css", "css/scan.css", "js/scan.js", "vendor/html5-qrcode-2.3.9.min.js"];
self.addEventListener("install", event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES))));
self.addEventListener("activate", event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k.startsWith("onilex-scanner-")).map(k => caches.delete(k))))));
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.pathname.startsWith("/api/")) return;
  event.respondWith(caches.match(event.request).then(hit => hit || fetch(event.request)));
});
