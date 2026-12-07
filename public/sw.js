/* CDRRMO DARC — service worker
   Caches the app shell so the checklist opens without signal.
   Data always comes from the network; failed marks are queued in
   localStorage by src/lib/offline.js and replayed when back online. */

const VERSION = 'cdrrmo-darc-v1'
const SHELL = ['/', '/index.html', '/manifest.webmanifest',
  '/assets/icon-192.png', '/assets/icon-512.png',
  '/assets/cdrrmo-logo.png', '/assets/cdrrmo-logo-transparent.png', '/assets/toledo-seal.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(SHELL)).catch(() => {})
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))
    )
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)

  // Never cache Supabase API/auth traffic.
  if (url.origin !== self.location.origin) return

  // Navigations: network first, fall back to the cached shell offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone()
          caches.open(VERSION).then((c) => c.put('/index.html', copy)).catch(() => {})
          return res
        })
        .catch(() => caches.match('/index.html').then((r) => r || caches.match('/')))
    )
    return
  }

  // Static assets: cache first, then network.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached
      return fetch(req).then((res) => {
        if (res.ok && (url.pathname.startsWith('/assets/') || url.pathname.endsWith('.js') || url.pathname.endsWith('.css'))) {
          const copy = res.clone()
          caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {})
        }
        return res
      }).catch(() => cached)
    })
  )
})
