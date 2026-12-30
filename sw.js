// KenRho Park Tennis Club — service worker
// Bump this version whenever any cached file changes, so old caches are
// dropped and clients pick up the new files.
const CACHE_NAME = "kenrho-shell-v30";

const SHELL_FILES = [
  "index.html",
  "auth.html",
  "dashboard.html",
  "admin.html",
  "admin-sheet.html",
  "offline.html",
  "css/styles.css",
  "css/home-hub.css",
  "js/home-hub.js",
  "js/signin-popup.js",
  "js/supabaseClient.js",
  "js/site.js",
  "js/auth.js",
  "js/member.js",
  "js/family-link.js",
  "js/admin.js",
  "assets/roll-and-rally.jpg",
  "assets/spring-smash-cancelled.jpg",
  "js/nav-fit.js",
  "calendar.html",
  "js/calendar.js",
  "js/league-banner.js",
  "leagues.html",
  "js/leagues.js",
  "admin-activity.html",
  "js/activity.js",
  "js/register-payments.js",
  "assets/spring-smash.jpg",
  "fundraiser.html",
  "js/fundraiser.js",
  "js/home-admin.js",
  "js/register-import.js",
  "coach.html",
  "members-list.html",
  "admin-accounts.html",
  "shop-records.html",
  "js/kr-boost.js",
  "js/auth-ui.js",
  "js/fees.js",
  "js/cms.js",
  "js/help-me.js",
  "js/read-aloud.js",
  "js/listen-everywhere.js",
  "js/voice-worker.js",
  "js/statement.js",
  "js/accounting.js",
  "js/admin-accounts.js",
  "js/shop-pdf.js",
  "js/shop-records.js",
  "shop.html",
  "js/shop.js",
  "js/admin-sheet.js",
  "js/admin-officers.js",
  "admin-officers.html",
  "js/admin-documents.js",
  "js/doc-pdf.js",
  "admin-documents.html",
  "js/admin-docs.js",
  "js/invoice.js",
  "js/read-aloud.js",
  "js/pwa.js",
  "assets/logo.png",
  "assets/logo-mark.png",
  "icons/kr-icon-192.png",
  "icons/kr-icon-512.png",
  "icons/kr-maskable-512.png",
  "icons/kr-apple-180.png",
  "icons/kr-favicon-32.png",
  "manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isStaticShellRequest(url) {
  // Only ever cache same-origin, GET requests for the app shell itself.
  // Supabase calls, fonts, CDN scripts and anything else always go to the
  // network untouched — this app's data is never served from cache.
  return url.origin === self.location.origin;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // never intercept writes
  const url = new URL(req.url);
  if (!isStaticShellRequest(url)) return; // let Supabase/CDN calls hit the network directly

  // Config holds environment-specific values (Supabase URL/key) that can
  // change after the app is already installed — never even fall back to cache.
  if (url.pathname.endsWith("/js/config.js")) {
    event.respondWith(fetch(req));
    return;
  }

  // Network-first for EVERYTHING in the shell (HTML, JS, CSS, images alike).
  // A stale cached copy of app code is far more dangerous for a live club
  // management app (silently showing old behaviour) than the minor latency
  // cost of checking the network first. The cache is purely a fallback for
  // when there's no connection at all — never the default source.
  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === "navigate" || req.headers.get("accept")?.includes("text/html")) {
            return caches.match("offline.html");
          }
          return Response.error();
        })
      )
  );
});
